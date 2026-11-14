/**
 * Row-level security policies (RLS stage 1, D-24 — docs/improvement/migrations/phase3-rls.sql).
 * Declared in the Drizzle schema so `drizzle-kit push` keeps them instead of dropping them.
 * FORCE ROW LEVEL SECURITY is not modelled by drizzle-kit (it neither sets nor clears it); the SQL
 * migration sets it once. The app sets `app.org_id` per transaction via withOrg (src/db/with-org.ts).
 */
import { sql } from "drizzle-orm";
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
