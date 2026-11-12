-- Phase 3.2 RBAC migration (approved by the user 2026-11-12; applied on dev DB the same day).
-- Before running on production: take a backup and run the read-only report
--   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/rbac-integrity.ts
-- Rows 1–3 below delete exactly what that report lists. Then run scripts/backfill-permissions.ts (EVAL-007).
BEGIN;

-- 1. duplicates (keep one row per pair)
DELETE FROM role_permissions a USING role_permissions b
 WHERE a.role_id = b.role_id AND a.permission_id = b.permission_id AND a.id > b.id;
DELETE FROM user_roles a USING user_roles b
 WHERE a.user_id = b.user_id AND a.role_id = b.role_id AND a.id > b.id;

-- 2. Q-24: org roles assigned to users of another org
DELETE FROM user_roles ur USING users u, roles r
 WHERE ur.user_id = u.id AND ur.role_id = r.id
   AND r.organization_id IS NOT NULL AND r.organization_id <> u.organization_id;

-- 3. constraints (src/db/schema/rbac.ts) and Q-20 column drop
ALTER TABLE role_permissions ADD CONSTRAINT role_permissions_role_perm_uq UNIQUE (role_id, permission_id);
ALTER TABLE user_roles ADD CONSTRAINT user_roles_user_role_uq UNIQUE (user_id, role_id);
ALTER TABLE user_roles DROP COLUMN org_unit_id;

COMMIT;

-- Rollback (structure only; deleted duplicate/cross-org rows come back only from the backup):
-- ALTER TABLE user_roles ADD COLUMN org_unit_id uuid REFERENCES org_units(id) ON DELETE CASCADE;
-- ALTER TABLE user_roles DROP CONSTRAINT user_roles_user_role_uq;
-- ALTER TABLE role_permissions DROP CONSTRAINT role_permissions_role_perm_uq;
