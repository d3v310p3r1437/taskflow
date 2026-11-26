import { sql } from "drizzle-orm";
import type { PgDatabase } from "drizzle-orm/pg-core";
import type { PostgresJsQueryResultHKT } from "drizzle-orm/postgres-js";
import { db, dbSystem } from "./index";
import type * as schema from "./schema";

/** The transaction handle passed to `withOrg` callbacks. */
export type OrgTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function assertOrgId(orgId: string): void {
  if (typeof orgId !== "string" || !UUID_RE.test(orgId)) {
    throw new Error("withOrg: organization id must be a UUID");
  }
}

/**
 * Switches an open transaction to another organization's context (transaction-scoped).
 * For the rare atomic action spanning several orgs (super-admin bulk operations); run the
 * per-org steps sequentially after each switch. Prefer `withOrg` otherwise.
 */
export async function setTxOrg(tx: OrgTx, orgId: string): Promise<void> {
  assertOrgId(orgId);
  await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
}

/**
 * Runs `fn` inside a transaction whose `app.org_id` is `orgId` (transaction-scoped
 * `set_config`, safe with pooled connections). RLS policies on the stage-1 tables compare
 * `organization_id` to this setting (D-24).
 *
 * Keep permission checks and other independent awaits outside `fn`: the transaction holds a
 * pooled connection until it returns.
 */
export async function withOrg<T>(orgId: string, fn: (tx: OrgTx) => Promise<T>): Promise<T> {
  assertOrgId(orgId);
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.org_id', ${orgId}, true)`);
    return fn(tx);
  });
}

/** A query client: the app/system database or a `withOrg` transaction. */
export type DbClient = PgDatabase<PostgresJsQueryResultHKT, typeof schema>;

/**
 * Org context when `orgId` is set; otherwise the owner client (`dbSystem`, bypasses RLS).
 * Only for super-admin views that deliberately span every organization (orgId = null).
 */
export async function withOrgOrSystem<T>(
  orgId: string | null,
  fn: (client: DbClient) => Promise<T>,
): Promise<T> {
  if (orgId) return withOrg(orgId, fn);
  // dbSystem: super-admin cross-organization read — no single org context exists.
  return fn(dbSystem);
}

/**
 * Transactional `withOrgOrSystem`: `withOrg` when `orgId` is set, otherwise one owner transaction
 * (super-admin action with no single org). Prefer passing the target record's org instead of null.
 */
export async function withOrgOrSystemTx<T>(
  orgId: string | null,
  fn: (tx: OrgTx) => Promise<T>,
): Promise<T> {
  if (orgId) return withOrg(orgId, fn);
  // dbSystem: super-admin action spanning organizations — keep it atomic.
  return dbSystem.transaction(fn);
}
