-- MP-01 — attendance (Ирц): 5 tables + RLS, and organization_modules.module_key CHECK gains 'attendance'.
-- Order: run BEFORE the MP-01 image (and after rm23-organization-modules.sql).
-- psql -v ON_ERROR_STOP=1 -f mp01-attendance.sql
-- Matches src/db/schema/attendance.ts (a later db:push reports "No changes"). Idempotent.
-- New permissions attendance:manage / attendance:manage:unit / attendance:kiosk are added by
-- `npx tsx scripts/backfill-permissions.ts` (idempotent), not here.
-- Rollback (only together with the pre-MP-01 image):
--   BEGIN;
--   DELETE FROM organization_modules WHERE module_key = 'attendance';  -- before restoring the old CHECK, else it fails
--   DROP TABLE IF EXISTS attendance_corrections, attendance_punches, attendance_device_users, attendance_import_batches, attendance_settings;
--   ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_48174f4c;
--   ALTER TABLE organization_modules ADD CONSTRAINT organization_modules_module_key_check_2068831d CHECK (module_key IN ('feed', 'announcements', 'chat', 'letters', 'requests', 'files', 'leave', 'work-schedule', 'briefings', 'tasks', 'plans', 'meetings', 'evaluations', 'review360', 'kpi', 'okr', 'org-values', 'quiz', 'crossword', 'wordsearch', 'surveys', 'badges'));
--   COMMIT;
BEGIN;

CREATE TABLE IF NOT EXISTS attendance_settings (
  id                uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id   uuid NOT NULL,
  default_start     varchar(5) NOT NULL DEFAULT '09:00',
  default_end       varchar(5) NOT NULL DEFAULT '18:00',
  work_weekdays     integer[] NOT NULL DEFAULT '{1,2,3,4,5}',
  late_grace_min    integer NOT NULL DEFAULT 0,
  early_grace_min   integer NOT NULL DEFAULT 0,
  default_break_min integer NOT NULL DEFAULT 60,
  qr_only           boolean NOT NULL DEFAULT false,
  method_web        boolean NOT NULL DEFAULT true,
  method_qr         boolean NOT NULL DEFAULT true,
  method_import     boolean NOT NULL DEFAULT true,
  qr_secret         varchar(64) NOT NULL,
  created_at        timestamptz NOT NULL DEFAULT now(),
  updated_at        timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_settings_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT attendance_settings_org_unique UNIQUE (organization_id),
  CONSTRAINT attendance_settings_grace_check CHECK (late_grace_min >= 0 AND early_grace_min >= 0 AND default_break_min >= 0)
);

CREATE TABLE IF NOT EXISTS attendance_import_batches (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  file_name        varchar(255) NOT NULL,
  row_count        integer NOT NULL DEFAULT 0,
  inserted_count   integer NOT NULL DEFAULT 0,
  skipped_count    integer NOT NULL DEFAULT 0,
  mapping          jsonb,
  uploaded_by      uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_import_batches_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT attendance_import_batches_uploaded_by_users_id_fk FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS attendance_import_batches_org_idx ON attendance_import_batches (organization_id, created_at);

CREATE TABLE IF NOT EXISTS attendance_punches (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  user_id          uuid NOT NULL,
  punched_at       timestamptz NOT NULL,
  direction        varchar(10) NOT NULL DEFAULT 'auto',
  source           varchar(12) NOT NULL,
  ip               varchar(64),
  import_batch_id  uuid,
  device_user_id   varchar(64),
  created_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_punches_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT attendance_punches_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT attendance_punches_import_batch_fk FOREIGN KEY (import_batch_id) REFERENCES attendance_import_batches(id) ON DELETE SET NULL,
  CONSTRAINT attendance_punches_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT attendance_punches_user_time_source_unique UNIQUE (user_id, punched_at, source),
  CONSTRAINT attendance_punches_direction_check_e8bfd6cd CHECK (direction IN ('in', 'out', 'auto')),
  CONSTRAINT attendance_punches_source_check_ee616d37 CHECK (source IN ('web', 'qr', 'import', 'correction', 'device'))
);
CREATE INDEX IF NOT EXISTS attendance_punches_org_time_idx ON attendance_punches (organization_id, punched_at);
CREATE INDEX IF NOT EXISTS attendance_punches_batch_idx ON attendance_punches (import_batch_id);

CREATE TABLE IF NOT EXISTS attendance_device_users (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  device_user_id   varchar(64) NOT NULL,
  user_id          uuid NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_device_users_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT attendance_device_users_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT attendance_device_users_org_device_unique UNIQUE (organization_id, device_user_id),
  CONSTRAINT attendance_device_users_org_user_unique UNIQUE (organization_id, user_id)
);

CREATE TABLE IF NOT EXISTS attendance_corrections (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  user_id          uuid NOT NULL,
  work_date        date NOT NULL,
  requested_in     timestamptz,
  requested_out    timestamptz,
  reason           text NOT NULL,
  status           varchar(10) NOT NULL DEFAULT 'pending',
  reviewed_by      uuid,
  reviewed_at      timestamptz,
  review_note      text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT attendance_corrections_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT attendance_corrections_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT attendance_corrections_reviewed_by_users_id_fk FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT attendance_corrections_status_check_2e71eee3 CHECK (status IN ('pending', 'approved', 'rejected'))
);
CREATE INDEX IF NOT EXISTS attendance_corrections_org_status_idx ON attendance_corrections (organization_id, status, work_date);
CREATE INDEX IF NOT EXISTS attendance_corrections_user_date_idx ON attendance_corrections (user_id, work_date);

-- organization_modules.module_key CHECK: add 'attendance' (name carries a hash of the value list)
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_2068831d;
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_48174f4c;
DO $$ BEGIN
  -- a later migration may already have installed a longer list: keep it
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'organization_modules'::regclass AND conname LIKE 'organization\_modules\_module\_key\_check%') THEN
    ALTER TABLE organization_modules ADD CONSTRAINT organization_modules_module_key_check_48174f4c CHECK (module_key IN ('feed', 'announcements', 'chat', 'letters', 'requests', 'files', 'leave', 'work-schedule', 'briefings', 'tasks', 'plans', 'meetings', 'evaluations', 'review360', 'kpi', 'okr', 'org-values', 'quiz', 'crossword', 'wordsearch', 'surveys', 'badges', 'attendance'));
  END IF;
END $$;

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['attendance_settings', 'attendance_import_batches', 'attendance_punches', 'attendance_device_users', 'attendance_corrections'] LOOP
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
