import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";
import { createOrgRoutedClient, type RequestOrg } from "./org-routing";

/**
 * Two connections (RLS stage 1, D-24 / docs/improvement/research/RLS_DESIGN.md):
 *
 * - `DATABASE_URL` — owner role (`taskflow`, BYPASSRLS). Used by `dbSystem`, `migrationDb`
 *   and scripts.
 * - `DATABASE_URL_APP` — app role (`taskflow_app`, NOBYPASSRLS, not owner). Used by `db`.
 *   Falls back to `DATABASE_URL` until every environment (CI, scripts) sets it.
 */
const ownerConnectionString = process.env.DATABASE_URL!;
const appConnectionString = process.env.DATABASE_URL_APP ?? ownerConnectionString;

// Without the app role the owner connection is used and RLS is bypassed (fail-open) — say so loudly
// at runtime in production (not during `next build`, which also loads this module).
if (
  process.env.NODE_ENV === "production" &&
  process.env.NEXT_PHASE !== "phase-production-build" &&
  !process.env.DATABASE_URL_APP
) {
  console.error("[db] DATABASE_URL_APP is not set: the app runs as the owner role and Postgres RLS is NOT enforced.");
}

// Q-50: every session uses UB time, so CURRENT_DATE, `ts::date`, TO_CHAR and 'yyyy-MM-dd'::date
// comparisons follow Asia/Ulaanbaatar day boundaries regardless of the DB server's timezone
// (postgres:16 defaults to UTC). Matches `src/lib/utils/tz.ts`.
const connection = { TimeZone: "Asia/Ulaanbaatar" };

// For migrations and one-off queries (max 1 connection)
const migrationClient = postgres(ownerConnectionString, { max: 1, connection });

// For the app (pooled)
const queryClient = postgres(appConnectionString, {
  max: 20,          // layout renders many parallel queries — default 10 is too low
  idle_timeout: 30, // drop idle connections after 30s to avoid stale ones after long uploads
  connect_timeout: 10,
  connection,
});

// Owner pool for the code paths that have no organization context by nature. Since 8b.3 (D-45)
// Better-Auth runs here too (session lookup on every request), hence 10.
const systemClient = postgres(ownerConnectionString, {
  max: 10,
  idle_timeout: 30,
  connect_timeout: 10,
  connection,
});

// RLS stage 3 (RM-07 / D-52): `db` routes each query to the request organization's pool
// (`app.org_id` as a connection startup parameter) — src/db/org-routing.ts. DB_ORG_ROUTING=0 turns it
// off — NOT a rollback: stage-3 tables (since batch 3b also users) then return nothing, so every
// session reads as inactive and nobody can work. Roll back with the batch's rollback SQL instead.
let orgResolver: (() => Promise<RequestOrg>) | null = null;
/** Registered by `@/lib/rbac` (cannot be imported here — import cycle). */
export function setOrgResolver(fn: () => Promise<RequestOrg>) { orgResolver = fn; }
const orgRouting = process.env.DB_ORG_ROUTING !== "0";
const routedClient = orgRouting
  ? createOrgRoutedClient({
      bare: queryClient,
      system: systemClient,
      makePool: (orgId) => postgres(appConnectionString, {
        max: Number(process.env.DB_ORG_POOL_MAX ?? 5), // per org; 10 orgs × 5 + 20 + 10 + 1 < max_connections 100
        idle_timeout: 30,
        connect_timeout: 10,
        connection: { ...connection, "app.org_id": orgId },
      }),
      resolveOrgId: () => orgResolver,
    })
  : queryClient;


/**
 * App client (RLS applies). The full list of RLS tables is `src/db/rls-tables.ts`: stage 1/2 tables
 * are queried through `withOrg()` (`src/db/with-org.ts`); stage-3 tables rely on the routed
 * connection's `app.org_id` (or `asOrg()` outside a request). Without an org context they return
 * 0 rows and refuse writes.
 */
export const db = drizzle(routedClient, { schema });

/**
 * Owner client — bypasses RLS. Only for code with no organization context by nature
 * (Better-Auth, auth hooks before sign-in, background jobs spanning orgs). Every use carries a comment
 * saying why; `tests/unit/rls-access.test.ts` tracks it.
 */
export const dbSystem = drizzle(systemClient, { schema });

export const migrationDb = drizzle(migrationClient, { schema });

/** The `tx` handed to `db.transaction(...)` / `withOrg(...)` callbacks. */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];
