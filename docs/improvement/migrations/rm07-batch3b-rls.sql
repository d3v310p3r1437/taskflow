-- RM-07 / D-52 batch 3b: RLS on the identity tables — users, organizations, sessions, accounts,
-- role_permissions — plus a user-org write check on four batch-3a child tables.
--   users            organization_id = app.org_id (organization_id ONLY — a users policy that read
--                    user_org_units / user_roles would recurse: their policies sub-select users)
--   organizations    id = app.org_id (new organizations: super-admin owner pool or withOrg(<new id>))
--   sessions,        visible with their user (users is under RLS). The 8b column grants stay
--   accounts         (phase8b-auth-grants.sql: no token / password hash reads for the app role)
--   role_permissions readable with the role (system roles included); writable only for the org's own roles
--   conversation_members, announcement_targets/reads/reactions: writes also require the referenced user
--                    to be in the caller's org (a foreign key is checked without RLS)
-- permissions (global catalog) and verifications (Better-Auth only, no app grants) stay without RLS.
--
-- PREREQUISITE: the batch-3b image (sign-in hooks on dbSystem). On an older image the sign-in hooks
-- read users through the bare app pool → inactive-account check and lockout silently pass.
-- Policies are also declared in src/db/schema (orgIsolation / ownOrganization / viaParent / viaRole)
-- so drizzle-kit push keeps them; FORCE is set only here. Idempotent. Rollback: rm07-batch3b-rls-rollback.sql.
BEGIN;

-- users
ALTER TABLE users ENABLE ROW LEVEL SECURITY;
ALTER TABLE users FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation ON users;
CREATE POLICY org_isolation ON users
  USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid);

-- organizations
ALTER TABLE organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE organizations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation ON organizations;
CREATE POLICY org_isolation ON organizations
  USING (id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (id = nullif(current_setting('app.org_id', true), '')::uuid);

-- sessions, accounts: through users
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['sessions','accounts'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON %1$I
      USING (EXISTS (SELECT 1 FROM users p WHERE p.id = %1$I.user_id))
      WITH CHECK (EXISTS (SELECT 1 FROM users p WHERE p.id = %1$I.user_id))$p$, t);
  END LOOP;
END $$;

-- role_permissions: read with the role, write only the org's own roles
ALTER TABLE role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE role_permissions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation_read ON role_permissions;
DROP POLICY IF EXISTS org_isolation_write ON role_permissions;
CREATE POLICY org_isolation_read ON role_permissions FOR SELECT
  USING (EXISTS (SELECT 1 FROM roles r WHERE r.id = role_permissions.role_id));
CREATE POLICY org_isolation_write ON role_permissions FOR ALL
  USING (EXISTS (SELECT 1 FROM roles r WHERE r.id = role_permissions.role_id
                 AND r.organization_id = nullif(current_setting('app.org_id', true), '')::uuid))
  WITH CHECK (EXISTS (SELECT 1 FROM roles r WHERE r.id = role_permissions.role_id
                 AND r.organization_id = nullif(current_setting('app.org_id', true), '')::uuid));

-- batch-3a children that reference a user: add the user-org write check (USING unchanged)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('conversation_members',   'conversations', 'conversation_id', false),
    ('announcement_targets',   'announcements', 'announcement_id', true),
    ('announcement_reads',     'announcements', 'announcement_id', false),
    ('announcement_reactions', 'announcements', 'announcement_id', false)
  ) AS v(child, parent, fk, nullable) LOOP
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', r.child);
    EXECUTE format($p$CREATE POLICY org_isolation ON %1$I
      USING (EXISTS (SELECT 1 FROM %2$I p WHERE p.id = %1$I.%3$I))
      WITH CHECK (EXISTS (SELECT 1 FROM %2$I p WHERE p.id = %1$I.%3$I) AND %4$s)$p$,
      r.child, r.parent, r.fk,
      CASE WHEN r.nullable THEN format('(%1$I.user_id IS NULL OR %2$s)', r.child,
             format($u$EXISTS (SELECT 1 FROM users u WHERE u.id = %1$I.user_id AND u.organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$u$, r.child))
           ELSE format($u$EXISTS (SELECT 1 FROM users u WHERE u.id = %1$I.user_id AND u.organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$u$, r.child)
      END);
  END LOOP;
END $$;

COMMIT;
