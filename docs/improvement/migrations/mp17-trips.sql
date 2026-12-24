-- MP-17 — business trips (Албан томилолт): 3 tables + RLS, and organization_modules.module_key CHECK gains 'trips'.
-- Order: run BEFORE the MP-17 image (and after mp01-attendance.sql): the new image reads business_trips for attendance.
-- psql -v ON_ERROR_STOP=1 -f mp17-trips.sql
-- Matches src/db/schema/trips.ts (a later db:push reports "No changes"). Idempotent.
-- New permissions trip:manage / trip:manage:unit are added by `npx tsx scripts/backfill-permissions.ts`, not here.
-- Rollback (only together with the pre-MP-17 image):
--   BEGIN;
--   DELETE FROM organization_modules WHERE module_key = 'trips';  -- before restoring the old CHECK, else it fails
--   DROP TABLE IF EXISTS business_trip_attachments, business_trip_members, business_trips;
--   ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_acd9a9a8;
--   ALTER TABLE organization_modules ADD CONSTRAINT organization_modules_module_key_check_48174f4c CHECK (module_key IN ('feed', 'announcements', 'chat', 'letters', 'requests', 'files', 'leave', 'work-schedule', 'briefings', 'tasks', 'plans', 'meetings', 'evaluations', 'review360', 'kpi', 'okr', 'org-values', 'quiz', 'crossword', 'wordsearch', 'surveys', 'badges', 'attendance'));
--   ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_19aca816;
--   -- trip files stay on disk; their registry rows must go first: DELETE FROM uploads WHERE module = 'trips';
--   ALTER TABLE uploads ADD CONSTRAINT uploads_module_check_e22a90ea CHECK (module IN ('chat', 'letters', 'briefings', 'announcements', 'tasks', 'service-requests', 'feed', 'quiz', 'repository', 'hr-docs', 'employee-photos'));
--   COMMIT;
BEGIN;

CREATE TABLE IF NOT EXISTS business_trips (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  requested_by     uuid NOT NULL,
  destination      varchar(300) NOT NULL,
  purpose          text NOT NULL,
  start_date       date NOT NULL,
  end_date         date NOT NULL,
  transport        varchar(20) NOT NULL DEFAULT 'car',
  cost_amount      numeric(14,2),
  cost_note        text,
  status           varchar(20) NOT NULL DEFAULT 'pending',
  reviewed_by      uuid,
  reviewed_at      timestamptz,
  review_note      text,
  cancelled_by     uuid,
  cancelled_at     timestamptz,
  cancel_reason    text,
  report_text      text,
  reported_by      uuid,
  reported_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_trips_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT business_trips_requested_by_users_id_fk FOREIGN KEY (requested_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT business_trips_reviewed_by_users_id_fk FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT business_trips_cancelled_by_users_id_fk FOREIGN KEY (cancelled_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT business_trips_reported_by_users_id_fk FOREIGN KEY (reported_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT business_trips_dates_check CHECK (end_date >= start_date),
  CONSTRAINT business_trips_status_check_05453483 CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled', 'reported')),
  CONSTRAINT business_trips_transport_check_e65b6d15 CHECK (transport IN ('car', 'bus', 'train', 'plane', 'other'))
);
CREATE INDEX IF NOT EXISTS business_trips_org_status_idx ON business_trips (organization_id, status, start_date);
CREATE INDEX IF NOT EXISTS business_trips_requester_idx ON business_trips (requested_by);

CREATE TABLE IF NOT EXISTS business_trip_members (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  trip_id          uuid NOT NULL,
  user_id          uuid NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_trip_members_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT business_trip_members_trip_id_business_trips_id_fk FOREIGN KEY (trip_id) REFERENCES business_trips(id) ON DELETE CASCADE,
  CONSTRAINT business_trip_members_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT business_trip_members_trip_user_unique UNIQUE (trip_id, user_id)
);
CREATE INDEX IF NOT EXISTS business_trip_members_user_idx ON business_trip_members (user_id);

CREATE TABLE IF NOT EXISTS business_trip_attachments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  trip_id          uuid NOT NULL,
  file_name        varchar(255) NOT NULL,
  file_url         text NOT NULL,
  file_size        integer,
  mime_type        varchar(120),
  uploaded_by      uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT business_trip_attachments_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT business_trip_attachments_trip_id_business_trips_id_fk FOREIGN KEY (trip_id) REFERENCES business_trips(id) ON DELETE CASCADE,
  CONSTRAINT business_trip_attachments_uploaded_by_users_id_fk FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS business_trip_attachments_trip_idx ON business_trip_attachments (trip_id);

-- organization_modules.module_key CHECK: add 'trips' (name carries a hash of the value list)
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_2068831d;
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_48174f4c;
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_acd9a9a8;
DO $$ BEGIN
  -- a later migration may already have installed a longer list: keep it
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'organization_modules'::regclass AND conname LIKE 'organization\_modules\_module\_key\_check%') THEN
    ALTER TABLE organization_modules ADD CONSTRAINT organization_modules_module_key_check_acd9a9a8 CHECK (module_key IN ('feed', 'announcements', 'chat', 'letters', 'requests', 'files', 'leave', 'work-schedule', 'briefings', 'tasks', 'plans', 'meetings', 'evaluations', 'review360', 'kpi', 'okr', 'org-values', 'quiz', 'crossword', 'wordsearch', 'surveys', 'badges', 'attendance', 'trips'));
  END IF;
END $$;

-- uploads.module CHECK: add 'trips' (report attachments under private/uploads/trips/<org>/)
ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_e22a90ea;
ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_19aca816;
DO $$ BEGIN
  -- a later migration may already have installed a longer list: keep it
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'uploads'::regclass AND conname LIKE 'uploads\_module\_check%') THEN
    ALTER TABLE uploads ADD CONSTRAINT uploads_module_check_19aca816 CHECK (module IN ('chat', 'letters', 'briefings', 'announcements', 'tasks', 'service-requests', 'feed', 'quiz', 'repository', 'hr-docs', 'employee-photos', 'trips'));
  END IF;
END $$;

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['business_trips', 'business_trip_members', 'business_trip_attachments'] LOOP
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
