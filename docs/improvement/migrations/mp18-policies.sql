-- MP-18 — policies and regulations (Дүрэм, журам): 4 tables + RLS; organization_modules and uploads CHECKs gain 'policies'.
-- Order: run BEFORE the MP-18 image (and after mp17-trips.sql): the new image reads policies for the dashboard card.
-- psql -v ON_ERROR_STOP=1 -f mp18-policies.sql
-- Matches src/db/schema/policies.ts (a later db:push reports "No changes"). Idempotent.
-- New permissions policy:manage / policy:report:unit are added by `npx tsx scripts/backfill-permissions.ts`, not here.
-- Rollback (only together with the pre-MP-18 image; loses the acknowledgement evidence):
--   BEGIN;
--   DELETE FROM organization_modules WHERE module_key = 'policies';
--   DROP TABLE IF EXISTS policy_acks, policy_targets, policy_versions, policies;
--   ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_6d9b440e;
--   DELETE FROM uploads WHERE module = 'policies';  -- registry rows only; the files stay on disk
--   ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_cf402124;
--   COMMIT;  -- then run mp17-trips.sql again: it puts the previous CHECK lists back
BEGIN;

CREATE TABLE IF NOT EXISTS policies (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  title            varchar(300) NOT NULL,
  code             varchar(50),
  category         varchar(100),
  status           varchar(20) NOT NULL DEFAULT 'draft',
  ack_days         integer NOT NULL DEFAULT 7,
  created_by       uuid,
  archived_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT policies_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT policies_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT policies_ack_days_check CHECK (ack_days BETWEEN 1 AND 365),
  CONSTRAINT policies_status_check_c2957ce4 CHECK (status IN ('draft', 'active', 'archived'))
);
CREATE INDEX IF NOT EXISTS policies_org_status_idx ON policies (organization_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS policies_org_code_unique ON policies (organization_id, code) WHERE code IS NOT NULL;

CREATE TABLE IF NOT EXISTS policy_versions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  policy_id        uuid NOT NULL,
  version_no       integer NOT NULL,
  body             text,
  file_url         text,
  file_name        varchar(255),
  change_note      text,
  effective_date   date NOT NULL,
  requires_ack     boolean NOT NULL DEFAULT true,
  published_by     uuid,
  published_at     timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT policy_versions_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT policy_versions_policy_id_policies_id_fk FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE,
  CONSTRAINT policy_versions_published_by_users_id_fk FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT policy_versions_policy_no_unique UNIQUE (policy_id, version_no),
  CONSTRAINT policy_versions_content_check CHECK (published_at IS NULL OR body IS NOT NULL OR file_url IS NOT NULL)
);
CREATE UNIQUE INDEX IF NOT EXISTS policy_versions_one_draft_unique ON policy_versions (policy_id) WHERE published_at IS NULL;

CREATE TABLE IF NOT EXISTS policy_targets (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  policy_id        uuid NOT NULL,
  target_type      varchar(20) NOT NULL,
  org_unit_id      uuid,
  position_id      uuid,
  include_subunits boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT policy_targets_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT policy_targets_policy_id_policies_id_fk FOREIGN KEY (policy_id) REFERENCES policies(id) ON DELETE CASCADE,
  CONSTRAINT policy_targets_org_unit_id_org_units_id_fk FOREIGN KEY (org_unit_id) REFERENCES org_units(id) ON DELETE CASCADE,
  CONSTRAINT policy_targets_position_id_positions_id_fk FOREIGN KEY (position_id) REFERENCES positions(id) ON DELETE CASCADE,
  CONSTRAINT policy_targets_ref_check CHECK ((target_type = 'all' AND org_unit_id IS NULL AND position_id IS NULL) OR (target_type = 'unit' AND org_unit_id IS NOT NULL AND position_id IS NULL) OR (target_type = 'position' AND position_id IS NOT NULL AND org_unit_id IS NULL)),
  CONSTRAINT policy_targets_type_check_588e17d9 CHECK (target_type IN ('all', 'unit', 'position'))
);
CREATE INDEX IF NOT EXISTS policy_targets_policy_idx ON policy_targets (policy_id);

CREATE TABLE IF NOT EXISTS policy_acks (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  version_id       uuid NOT NULL,
  user_id          uuid NOT NULL,
  acked_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT policy_acks_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT policy_acks_version_id_policy_versions_id_fk FOREIGN KEY (version_id) REFERENCES policy_versions(id) ON DELETE CASCADE,
  CONSTRAINT policy_acks_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT policy_acks_version_user_unique UNIQUE (version_id, user_id)
);
CREATE INDEX IF NOT EXISTS policy_acks_user_idx ON policy_acks (user_id);

-- organization_modules.module_key CHECK: add 'policies' (name carries a hash of the value list)
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_acd9a9a8;
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_6d9b440e;
DO $$ BEGIN
  -- a later migration may already have installed a longer list: keep it
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'organization_modules'::regclass AND conname LIKE 'organization\_modules\_module\_key\_check%') THEN
    ALTER TABLE organization_modules ADD CONSTRAINT organization_modules_module_key_check_6d9b440e CHECK (module_key IN ('feed', 'announcements', 'chat', 'letters', 'requests', 'files', 'leave', 'work-schedule', 'briefings', 'tasks', 'plans', 'meetings', 'evaluations', 'review360', 'kpi', 'okr', 'org-values', 'quiz', 'crossword', 'wordsearch', 'surveys', 'badges', 'attendance', 'trips', 'policies'));
  END IF;
END $$;

-- uploads.module CHECK: add 'policies' (files under private/uploads/policies/<org>/)
ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_19aca816;
ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_cf402124;
DO $$ BEGIN
  -- a later migration may already have installed a longer list: keep it
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'uploads'::regclass AND conname LIKE 'uploads\_module\_check%') THEN
    ALTER TABLE uploads ADD CONSTRAINT uploads_module_check_cf402124 CHECK (module IN ('chat', 'letters', 'briefings', 'announcements', 'tasks', 'service-requests', 'feed', 'quiz', 'repository', 'hr-docs', 'employee-photos', 'trips', 'policies'));
  END IF;
END $$;

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['policies', 'policy_versions', 'policy_targets', 'policy_acks'] LOOP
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
