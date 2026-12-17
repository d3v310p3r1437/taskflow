-- RM-23 — per-organization module switches: organization_modules (+ RLS).
-- Order: run BEFORE the RM-23 image. No row = module enabled, so nothing changes for existing orgs.
-- psql -v ON_ERROR_STOP=1 -f rm23-organization-modules.sql
-- Matches src/db/schema/organization-modules.ts (a later db:push reports "No changes"). Idempotent.
-- The new permission organizations:modules is added by `npx tsx scripts/backfill-permissions.ts` (idempotent), not here.
-- Rollback (only together with the pre-RM-23 image):
--   BEGIN; DROP TABLE IF EXISTS organization_modules; COMMIT;
BEGIN;

CREATE TABLE IF NOT EXISTS organization_modules (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  module_key      varchar(40) NOT NULL,
  is_enabled      boolean NOT NULL,
  changed_by      uuid,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT organization_modules_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT organization_modules_changed_by_users_id_fk FOREIGN KEY (changed_by) REFERENCES users(id),
  CONSTRAINT organization_modules_org_key_unique UNIQUE (organization_id, module_key),
  CONSTRAINT organization_modules_module_key_check_2068831d CHECK (module_key IN ('feed', 'announcements', 'chat', 'letters', 'requests', 'files', 'leave', 'work-schedule', 'briefings', 'tasks', 'plans', 'meetings', 'evaluations', 'review360', 'kpi', 'okr', 'org-values', 'quiz', 'crossword', 'wordsearch', 'surveys', 'badges'))
);

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['organization_modules'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON %I
      USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
      WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO taskflow_app', t);
  END LOOP;
END $$;

COMMIT;
