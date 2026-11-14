-- Phase 3.7 RLS stage 1 (D-24, approved by the user 2026-11-14; applied on dev the same day).
-- Prerequisites on production: role taskflow_app (NOBYPASSRLS) with grants — see
-- docs/improvement/research/RLS_DESIGN.md §5 — and DATABASE_URL_APP in .env.production.
-- The owner role (taskflow, superuser in the docker image) keeps bypassing RLS (dbSystem, scripts).
-- The same policies are declared in src/db/schema (rls.ts, rbac.ts, …) so drizzle-kit push keeps them;
-- FORCE is set only here (drizzle-kit does not manage it).
BEGIN;

-- organization_id tables
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['notifications','audit_logs','chat_messages','letters','annual_leave_requests'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON %I
      USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
      WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;

-- roles: system roles (organization_id NULL) readable by everyone, writes only within the org
ALTER TABLE roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation_read ON roles;
DROP POLICY IF EXISTS org_isolation_write ON roles;
CREATE POLICY org_isolation_read ON roles FOR SELECT
  USING (organization_id IS NULL OR organization_id = nullif(current_setting('app.org_id', true), '')::uuid);
CREATE POLICY org_isolation_write ON roles FOR ALL
  USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- user_roles: no organization_id column → through users (users itself has no RLS yet)
ALTER TABLE user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation ON user_roles;
CREATE POLICY org_isolation ON user_roles
  USING (EXISTS (SELECT 1 FROM users u WHERE u.id = user_roles.user_id
                 AND u.organization_id = nullif(current_setting('app.org_id', true), '')::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM users u WHERE u.id = user_roles.user_id
                 AND u.organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
          AND EXISTS (SELECT 1 FROM roles r WHERE r.id = user_roles.role_id
                 AND (r.organization_id IS NULL OR r.organization_id = nullif(current_setting('app.org_id', true), '')::uuid)));

COMMIT;

-- Rollback:
-- DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY['notifications','audit_logs','chat_messages','letters','annual_leave_requests','user_roles'] LOOP
--   EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
--   EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t);
--   EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t); END LOOP; END $$;
-- DROP POLICY IF EXISTS org_isolation_read ON roles; DROP POLICY IF EXISTS org_isolation_write ON roles;
-- ALTER TABLE roles NO FORCE ROW LEVEL SECURITY; ALTER TABLE roles DISABLE ROW LEVEL SECURITY;
