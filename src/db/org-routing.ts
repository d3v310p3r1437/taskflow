/**
 * RM-07 SPIKE (not for merge as is): route every `db` query to a per-organization connection pool
 * whose connections carry `app.org_id` as a startup parameter, so Postgres RLS applies to all
 * tables without wrapping each call site in `withOrg` (1 594 query sites on 93 tables).
 *
 * - The org comes from a resolver (the request's session, React-cached); while it resolves — and
 *   for calls with no session — queries use the bare app pool (no org: RLS tables see nothing,
 *   others behave as today). Those fallbacks are counted/logged so the remaining sites can be found.
 * - `withOrg` keeps working: its `set_config(..., true)` overrides the session value inside the tx.
 * - Pools are created lazily per org and drop idle connections (`idle_timeout`).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type postgres from "postgres";

type Sql = postgres.Sql<Record<string, unknown>>;
type Resolver = () => Promise<string | null>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const resolving = new AsyncLocalStorage<true>();

export const orgRoutingStats = { routed: 0, fallback: 0, pools: 0, fallbackSites: new Map<string, number>() };

export function createOrgRoutedClient(opts: {
  bare: Sql;
  makePool: (orgId: string) => Sql;
  resolveOrgId: () => Resolver | null;
  logFallback?: boolean;
}): Sql {
  const pools = new Map<string, Sql>();

  const poolFor = (orgId: string): Sql => {
    let p = pools.get(orgId);
    if (!p) {
      p = opts.makePool(orgId);
      // drizzle registers its transparent parsers/serializers on the client it was given (the bare one)
      Object.assign(p.options.parsers, opts.bare.options.parsers);
      Object.assign(p.options.serializers, opts.bare.options.serializers);
      pools.set(orgId, p);
      orgRoutingStats.pools++;
    }
    return p;
  };

  const pick = async (): Promise<Sql> => {
    if (resolving.getStore()) return opts.bare; // queries made while resolving the org
    const resolver = opts.resolveOrgId();
    let orgId: string | null = null;
    if (resolver) {
      try {
        orgId = await resolving.run(true, resolver);
      } catch {
        orgId = null; // no session (sign-in page, public route) — same as today's db
      }
    }
    if (orgId && UUID_RE.test(orgId)) {
      orgRoutingStats.routed++;
      return poolFor(orgId);
    }
    orgRoutingStats.fallback++;
    if (opts.logFallback) {
      const site = (new Error().stack ?? "").split("\n").slice(2, 9).map((l) => l.trim()).join(" | ");
      orgRoutingStats.fallbackSites.set(site.trim(), (orgRoutingStats.fallbackSites.get(site.trim()) ?? 0) + 1);
      console.warn("[org-routing] no org context →", site.trim());
    }
    return opts.bare;
  };

  // The surface drizzle's postgres-js session uses: unsafe(...) (+ .values()), begin(...), options.
  const routed = {
    options: opts.bare.options,
    unsafe(query: string, params?: unknown[], queryOpts?: unknown) {
      const run = () => pick().then((c) => c.unsafe(query, params as never, queryOpts as never));
      return {
        values: () => pick().then((c) => c.unsafe(query, params as never, queryOpts as never).values()),
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => run().then(res, rej),
        catch: (rej: (e: unknown) => unknown) => run().catch(rej),
      };
    },
    begin(...args: unknown[]) {
      return pick().then((c) => (c.begin as (...a: unknown[]) => unknown)(...args));
    },
    end: async () => {
      await Promise.all([...pools.values()].map((p) => p.end()));
    },
  };
  return routed as unknown as Sql;
}
