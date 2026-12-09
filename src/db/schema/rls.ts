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

/** Write check for child rows that reference a user: the user must belong to the caller's org.
 *  A foreign key is checked without RLS, so this is needed even though users is under RLS (batch 3b);
 *  the org is still compared explicitly so the check does not depend on the users policy.
 *  `nullable`: the column may be NULL (e.g. a unit target without a user) — NULL passes. */
export const USER_IN_ORG = (child: string, opts?: { nullable?: boolean }) => {
  const exists = sql`EXISTS (SELECT 1 FROM users u WHERE u.id = ${sql.raw(`${child}.user_id`)} AND u.organization_id = ${APP_ORG})`;
  return opts?.nullable ? sql`(${sql.raw(`${child}.user_id`)} IS NULL OR ${exists})` : exists;
};

/** organizations (RM-07 batch 3b): only the caller's own organization row. New organizations are
 *  created by a super-admin (owner pool) or inside withOrg(<new id>). */
export const ownOrganization = () =>
  pgPolicy("org_isolation", {
    as: "permissive",
    for: "all",
    using: sql`id = ${APP_ORG}`,
    withCheck: sql`id = ${APP_ORG}`,
  });

/**
 * Children of `roles` (role_permissions, batch 3b): readable when the role is (system roles have
 * organization_id NULL and are readable by every org), writable only for the caller's own roles —
 * the app must never change a system role's permissions.
 */
export const viaRole = (child: string) => [
  pgPolicy("org_isolation_read", {
    as: "permissive",
    for: "select",
    using: sql.raw(`EXISTS (SELECT 1 FROM roles r WHERE r.id = ${child}.role_id)`),
  }),
  pgPolicy("org_isolation_write", {
    as: "permissive",
    for: "all",
    using: sql`EXISTS (SELECT 1 FROM roles r WHERE r.id = ${sql.raw(`${child}.role_id`)} AND r.organization_id = ${APP_ORG})`,
    withCheck: sql`EXISTS (SELECT 1 FROM roles r WHERE r.id = ${sql.raw(`${child}.role_id`)} AND r.organization_id = ${APP_ORG})`,
  }),
];
