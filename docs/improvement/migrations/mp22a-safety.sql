-- MP-22 part A — safety reports and corrective actions (Зөрчил, осол): 5 tables + RLS; organization_modules and uploads CHECKs gain 'safety'.
-- Order: run BEFORE the MP-22A image (and after mp19-petitions.sql): the new image reads hse_actions for the dashboard card.
-- psql -v ON_ERROR_STOP=1 -f mp22a-safety.sql
-- Matches src/db/schema/safety.ts (a later db:push reports "No changes"). Idempotent.
-- New permissions hse:manage / hse:manage:unit are added by `npx tsx scripts/backfill-permissions.ts`, not here.
-- Rollback (only together with the pre-MP-22 image; LOSES every safety report):
--   BEGIN;
--   DELETE FROM organization_modules WHERE module_key = 'safety';
--   DROP TABLE IF EXISTS hse_photos, hse_events, hse_injuries, hse_actions, hse_reports;
--   ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_a5e05969;
--   DELETE FROM uploads WHERE module = 'safety';  -- registry rows only; the files stay on disk
--   ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_edae9077;
--   COMMIT;  -- then run mp19-petitions.sql again: it puts the previous CHECK lists back
BEGIN;

CREATE TABLE IF NOT EXISTS hse_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  seq_year integer NOT NULL,
  seq_no integer NOT NULL,
  kind varchar(20) NOT NULL,
  severity varchar(20) NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'new',
  org_unit_id uuid,
  location varchar(300) NOT NULL,
  occurred_on date NOT NULL,
  occurred_time time,
  description text NOT NULL,
  hide_reporter boolean NOT NULL DEFAULT false,
  reported_by uuid NOT NULL,
  investigator_id uuid,
  findings text,
  reject_reason text,
  closed_by uuid,
  closed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hse_reports_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_reports_org_unit_id_org_units_id_fk FOREIGN KEY (org_unit_id) REFERENCES org_units(id) ON DELETE SET NULL,
  CONSTRAINT hse_reports_reported_by_users_id_fk FOREIGN KEY (reported_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT hse_reports_investigator_id_users_id_fk FOREIGN KEY (investigator_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT hse_reports_closed_by_users_id_fk FOREIGN KEY (closed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT hse_reports_org_year_no_unique UNIQUE (organization_id, seq_year, seq_no),
  CONSTRAINT hse_reports_closed_check CHECK (status <> 'closed' OR (findings IS NOT NULL AND closed_at IS NOT NULL)),
  CONSTRAINT hse_reports_kind_check_4060cd36 CHECK (kind IN ('unsafe_condition', 'unsafe_act', 'near_miss', 'accident', 'poisoning')),
  CONSTRAINT hse_reports_severity_check_b2f1de65 CHECK (severity IN ('low', 'medium', 'high', 'critical')),
  CONSTRAINT hse_reports_status_check_3f096b29 CHECK (status IN ('new', 'investigating', 'action_required', 'closed', 'rejected'))
);
CREATE INDEX IF NOT EXISTS hse_reports_org_status_idx ON hse_reports (organization_id, status);
CREATE INDEX IF NOT EXISTS hse_reports_org_occurred_idx ON hse_reports (organization_id, occurred_on);
CREATE INDEX IF NOT EXISTS hse_reports_reported_by_idx ON hse_reports (reported_by);
CREATE INDEX IF NOT EXISTS hse_reports_investigator_idx ON hse_reports (investigator_id);

CREATE TABLE IF NOT EXISTS hse_injuries (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  report_id uuid NOT NULL,
  user_id uuid,
  person_name varchar(200),
  degree varchar(20) NOT NULL,
  description text NOT NULL,
  lost_days integer NOT NULL DEFAULT 0,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hse_injuries_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_injuries_report_id_hse_reports_id_fk FOREIGN KEY (report_id) REFERENCES hse_reports(id) ON DELETE CASCADE,
  CONSTRAINT hse_injuries_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT hse_injuries_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT hse_injuries_person_check CHECK ((user_id IS NULL) <> (person_name IS NULL)),
  CONSTRAINT hse_injuries_lost_days_check CHECK (lost_days BETWEEN 0 AND 3650),
  CONSTRAINT hse_injuries_degree_check_cc7cda33 CHECK (degree IN ('light', 'severe', 'fatal'))
);
CREATE INDEX IF NOT EXISTS hse_injuries_report_idx ON hse_injuries (report_id);

CREATE TABLE IF NOT EXISTS hse_actions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  report_id uuid NOT NULL,
  title varchar(500) NOT NULL,
  assignee_id uuid NOT NULL,
  due_date date NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'open',
  done_note text,
  done_at timestamptz,
  reason text,
  verified_by uuid,
  verified_at timestamptz,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hse_actions_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_actions_report_id_hse_reports_id_fk FOREIGN KEY (report_id) REFERENCES hse_reports(id) ON DELETE CASCADE,
  CONSTRAINT hse_actions_assignee_id_users_id_fk FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT hse_actions_verified_by_users_id_fk FOREIGN KEY (verified_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT hse_actions_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT hse_actions_done_check CHECK (status NOT IN ('done', 'verified') OR (done_note IS NOT NULL AND done_at IS NOT NULL)),
  CONSTRAINT hse_actions_verified_check CHECK (status <> 'verified' OR (verified_by IS NOT NULL AND verified_at IS NOT NULL AND verified_by <> assignee_id)),
  CONSTRAINT hse_actions_status_check_ceb31469 CHECK (status IN ('open', 'done', 'returned', 'verified', 'cancelled'))
);
CREATE INDEX IF NOT EXISTS hse_actions_report_idx ON hse_actions (report_id);
CREATE INDEX IF NOT EXISTS hse_actions_assignee_status_idx ON hse_actions (assignee_id, status);
CREATE INDEX IF NOT EXISTS hse_actions_org_status_due_idx ON hse_actions (organization_id, status, due_date);

CREATE TABLE IF NOT EXISTS hse_photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  report_id uuid NOT NULL,
  action_id uuid,
  file_url text NOT NULL,
  file_size integer,
  mime_type varchar(120),
  uploaded_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hse_photos_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_photos_report_id_hse_reports_id_fk FOREIGN KEY (report_id) REFERENCES hse_reports(id) ON DELETE CASCADE,
  CONSTRAINT hse_photos_action_id_hse_actions_id_fk FOREIGN KEY (action_id) REFERENCES hse_actions(id) ON DELETE CASCADE,
  CONSTRAINT hse_photos_uploaded_by_users_id_fk FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS hse_photos_report_idx ON hse_photos (report_id);
CREATE INDEX IF NOT EXISTS hse_photos_action_idx ON hse_photos (action_id);

CREATE TABLE IF NOT EXISTS hse_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  report_id uuid NOT NULL,
  actor_id uuid,
  type varchar(20) NOT NULL,
  note text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hse_events_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_events_report_id_hse_reports_id_fk FOREIGN KEY (report_id) REFERENCES hse_reports(id) ON DELETE CASCADE,
  CONSTRAINT hse_events_actor_id_users_id_fk FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT hse_events_type_check_308b3149 CHECK (type IN ('reported', 'assessed', 'findings', 'injury_added', 'injury_removed', 'action_added', 'action_changed', 'action_done', 'action_returned', 'action_verified', 'action_cancelled', 'closed', 'rejected'))
);
CREATE INDEX IF NOT EXISTS hse_events_report_idx ON hse_events (report_id, created_at);

-- organization_modules.module_key CHECK: add 'safety' (name carries a hash of the value list)
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_5c7a4f29;
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_a5e05969;
ALTER TABLE organization_modules ADD CONSTRAINT organization_modules_module_key_check_a5e05969 CHECK (module_key IN ('feed', 'announcements', 'chat', 'letters', 'requests', 'files', 'leave', 'work-schedule', 'briefings', 'tasks', 'plans', 'meetings', 'evaluations', 'review360', 'kpi', 'okr', 'org-values', 'quiz', 'crossword', 'wordsearch', 'surveys', 'badges', 'attendance', 'trips', 'policies', 'petitions', 'safety'));

-- uploads.module CHECK: add 'safety' (files under private/uploads/safety/<org>/)
ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_faeaafdb;
ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_edae9077;
ALTER TABLE uploads ADD CONSTRAINT uploads_module_check_edae9077 CHECK (module IN ('chat', 'letters', 'briefings', 'announcements', 'tasks', 'service-requests', 'feed', 'quiz', 'repository', 'hr-docs', 'employee-photos', 'trips', 'policies', 'petitions', 'safety'));

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['hse_reports', 'hse_injuries', 'hse_actions', 'hse_photos', 'hse_events'] LOOP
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
