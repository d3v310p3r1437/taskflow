/**
 * Row-level security policies (RLS stage 1, D-24 — docs/improvement/migrations/phase3-rls.sql).
 * Declared in the Drizzle schema so `drizzle-kit push` keeps them instead of dropping them.
 * FORCE ROW LEVEL SECURITY is not modelled by drizzle-kit (it neither sets nor clears it); the SQL
 * migration sets it once. The app sets `app.org_id` per transaction via withOrg (src/db/with-org.ts).
 */
import { sql, type SQL } from "drizzle-orm";
import { pgPolicy } from "drizzle-orm/pg-core";

export const APP_ORG = sql`nullif(current_setting('app.org_id', true), '')::uuid`;

/** Rows of the caller's org only (tables with an organization_id column). */
export const orgIsolation = () =>
  pgPolicy("org_isolation", {
    as: "permissive",
    for: "all",
    using: sql`organization_id = ${APP_ORG}`,
    withCheck: sql`organization_id = ${APP_ORG}`,
  });

/**
 * Child tables without an organization_id column (RM-07 batch 3a): a row is visible when its parent
 * row is. The parent is itself under RLS, so the EXISTS sub-select only finds parents of the
 * caller's org; `extraCheck` adds conditions for writes (e.g. the referenced user's org).
 * Columns are qualified with the child table name so they never resolve to a parent column.
 */
export const viaParent = (child: string, parent: string, fk: string, extraCheck?: SQL) => {
  const parentVisible = sql.raw(`EXISTS (SELECT 1 FROM ${parent} p WHERE p.id = ${child}.${fk})`);
  return pgPolicy("org_isolation", {
    as: "permissive",
    for: "all",
    using: parentVisible,
    withCheck: extraCheck ? sql`${parentVisible} AND ${extraCheck}` : parentVisible,
  });
};

/** Write check for child rows that reference a user: the user must belong to the caller's org
 *  (users is not under RLS yet — batch 3b — so the org is compared explicitly, as user_roles does). */
export const USER_IN_ORG = (child: string) =>
  sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${sql.raw(`${child}.user_id`)} AND u.organization_id = ${APP_ORG})`;
