/**
 * RLS stage 3 (RM-07 / D-52): route every `db` query to a per-organization connection pool whose
 * connections carry `app.org_id` as a startup parameter, so the Postgres RLS policies
 * (`organization_id = current_setting('app.org_id')`) apply without wrapping each call site in
 * `withOrg` (research/RLS_STAGE3_SPIKE.md).
 *
 * Which organization:
 *  1. an explicit `asOrg(orgId, fn)` scope (background timers, super-admin acting in one org);
 *  2. otherwise the request's session (resolver registered by `@/lib/rbac`, React-cached);
 *     a super-admin (platform role, sees every organization) gets the owner pool — the same as
 *     today's `withOrgOrSystem` → `dbSystem`; app-level filters still apply;
 *  3. no session / no request (sign-in page, Better-Auth hooks, timers without `asOrg`) → the bare
 *     app pool: RLS tables return nothing and refuse writes, other tables behave as before.
 * `withOrg` keeps working: its transaction-local `set_config` overrides the connection's value.
 * Pools are created lazily per organization and close idle connections (`idle_timeout`).
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type postgres from "postgres";

type Sql = postgres.Sql<Record<string, unknown>>;
/** An organization id, "system" for a super-admin (owner pool), or null (no session). */
export type RequestOrg = string | "system" | null;
type Resolver = () => Promise<RequestOrg>;

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Scope = { org: string | null; resolving?: boolean };
const scope = new AsyncLocalStorage<Scope>();

/** Counters for tests and diagnostics. */
export const orgRoutingStats = { routed: 0, system: 0, fallback: 0, pools: 0 };

/**
 * Runs `fn` with every `db` query in the given organization's context — for code that runs outside
 * a request (setInterval/setTimeout callbacks, SSE fan-out) or deliberately acts in one org.
 */
export function asOrg<T>(orgId: string, fn: () => T): T {
  if (!UUID_RE.test(orgId)) throw new Error("asOrg: organization id must be a UUID");
  return scope.run({ org: orgId }, fn);
}

export function createOrgRoutedClient(opts: {
  bare: Sql;
  /** Owner (BYPASSRLS) pool used for super-admin requests. */
  system: Sql;
  makePool: (orgId: string) => Sql;
  resolveOrgId: () => Resolver | null;
  onFallback?: () => void;
}): Sql {
  const pools = new Map<string, Sql>();

  const poolFor = (orgId: string): Sql => {
    let p = pools.get(orgId);
    if (!p) {
      p = opts.makePool(orgId);
      // drizzle registers its transparent parsers/serializers on the client it wraps (bare)
      Object.assign(p.options.parsers, opts.bare.options.parsers);
      Object.assign(p.options.serializers, opts.bare.options.serializers);
      pools.set(orgId, p);
      orgRoutingStats.pools++;
    }
    return p;
  };

  // `s` is the scope captured when the query was built — a builder awaited later (outside an
  // `asOrg` callback) still runs in the scope it was created in.
  const pick = async (s: Scope | undefined): Promise<Sql> => {
    if (s?.resolving) return opts.bare; // the resolver's own queries (must not recurse)
    let orgId: RequestOrg = s?.org ?? null;
    if (!orgId) {
      const resolver = opts.resolveOrgId();
      if (resolver) {
        try {
          orgId = await scope.run({ org: null, resolving: true }, resolver);
        } catch {
          orgId = null; // outside a request (headers() unavailable) or no session
        }
      }
    }
    if (orgId === "system") {
      orgRoutingStats.system++;
      return opts.system;
    }
    if (orgId && UUID_RE.test(orgId)) {
      orgRoutingStats.routed++;
      return poolFor(orgId);
    }
    orgRoutingStats.fallback++;
    opts.onFallback?.();
    return opts.bare;
  };

  // The surface drizzle's postgres-js session uses: unsafe(...) (+ .values()), begin(...), options.
  const routed = {
    options: opts.bare.options,
    unsafe(query: string, params?: unknown[], queryOpts?: unknown) {
      const s = scope.getStore();
      const run = () => pick(s).then((c) => c.unsafe(query, params as never, queryOpts as never));
      return {
        values: () => pick(s).then((c) => c.unsafe(query, params as never, queryOpts as never).values()),
        then: (res: (v: unknown) => unknown, rej?: (e: unknown) => unknown) => run().then(res, rej),
        catch: (rej: (e: unknown) => unknown) => run().catch(rej),
      };
    },
    begin(...args: unknown[]) {
      return pick(scope.getStore()).then((c) => (c.begin as (...a: unknown[]) => unknown)(...args));
    },
    end: async () => {
      await Promise.all([...pools.values()].map((p) => p.end()));
      await opts.bare.end();
    },
  };
  return routed as unknown as Sql;
}
