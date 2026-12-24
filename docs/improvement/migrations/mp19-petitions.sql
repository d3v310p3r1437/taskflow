-- MP-19 — citizens' petitions and complaints (Өргөдөл, гомдол): 5 tables + RLS; organization_modules and uploads CHECKs gain 'petitions'.
-- Order: run BEFORE the MP-19 image (and after mp18-policies.sql): the new image reads petitions for the dashboard card.
-- psql -v ON_ERROR_STOP=1 -f mp19-petitions.sql
-- Matches src/db/schema/petitions.ts (a later db:push reports "No changes"). Idempotent.
-- New permissions petition:register / petition:manage / petition:manage:unit are added by `npx tsx scripts/backfill-permissions.ts`, not here.
-- Rollback (only together with the pre-MP-19 image; LOSES every registered petition):
--   BEGIN;
--   DELETE FROM organization_modules WHERE module_key = 'petitions';
--   DROP TABLE IF EXISTS petition_attachments, petition_events, petitions, petition_topics, petition_settings;
--   ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_5c7a4f29;
--   DELETE FROM uploads WHERE module = 'petitions';  -- registry rows only; the files stay on disk
--   ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_faeaafdb;
--   COMMIT;  -- then run mp18-policies.sql again: it puts the previous CHECK lists back
BEGIN;

CREATE TABLE IF NOT EXISTS petition_settings (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  due_days         integer NOT NULL,
  day_mode         varchar(20) NOT NULL DEFAULT 'calendar',
  warn_days        integer NOT NULL DEFAULT 3,
  updated_by       uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT petition_settings_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT petition_settings_updated_by_users_id_fk FOREIGN KEY (updated_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT petition_settings_org_unique UNIQUE (organization_id),
  CONSTRAINT petition_settings_days_check CHECK (due_days BETWEEN 1 AND 365 AND warn_days BETWEEN 0 AND 30),
  CONSTRAINT petition_settings_mode_check_d0c42f74 CHECK (day_mode IN ('calendar', 'working'))
);

CREATE TABLE IF NOT EXISTS petition_topics (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  name             varchar(150) NOT NULL,
  is_active        boolean NOT NULL DEFAULT true,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT petition_topics_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT petition_topics_org_name_unique UNIQUE (organization_id, name)
);

CREATE TABLE IF NOT EXISTS petitions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  seq_year         integer NOT NULL,
  seq_no           integer NOT NULL,
  kind             varchar(20) NOT NULL,
  channel          varchar(20) NOT NULL,
  topic_id         uuid,
  subject          varchar(300) NOT NULL,
  body             text NOT NULL,
  citizen_name     varchar(200),
  citizen_phone    varchar(50),
  citizen_address  varchar(500),
  received_at      date NOT NULL,
  due_date         date NOT NULL,
  original_due_date date NOT NULL,
  status           varchar(20) NOT NULL DEFAULT 'new',
  org_unit_id      uuid,
  assignee_id      uuid,
  subject_user_id  uuid,
  answer_text      text,
  answered_by      uuid,
  answered_at      timestamptz,
  reject_reason    text,
  registered_by    uuid NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  updated_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT petitions_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT petitions_topic_id_petition_topics_id_fk FOREIGN KEY (topic_id) REFERENCES petition_topics(id) ON DELETE RESTRICT,
  CONSTRAINT petitions_org_unit_id_org_units_id_fk FOREIGN KEY (org_unit_id) REFERENCES org_units(id) ON DELETE SET NULL,
  CONSTRAINT petitions_assignee_id_users_id_fk FOREIGN KEY (assignee_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT petitions_subject_user_id_users_id_fk FOREIGN KEY (subject_user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT petitions_answered_by_users_id_fk FOREIGN KEY (answered_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT petitions_registered_by_users_id_fk FOREIGN KEY (registered_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT petitions_org_year_no_unique UNIQUE (organization_id, seq_year, seq_no),
  CONSTRAINT petitions_subject_not_assignee_check CHECK (assignee_id IS NULL OR subject_user_id IS NULL OR assignee_id <> subject_user_id),
  CONSTRAINT petitions_due_check CHECK (due_date >= received_at),
  CONSTRAINT petitions_answer_check CHECK (status NOT IN ('answered', 'closed') OR (answer_text IS NOT NULL AND answered_at IS NOT NULL)),
  CONSTRAINT petitions_kind_check_7b775802 CHECK (kind IN ('request', 'complaint', 'suggestion', 'thanks')),
  CONSTRAINT petitions_channel_check_9fb9c762 CHECK (channel IN ('in_person', 'phone', 'written', 'online', 'other')),
  CONSTRAINT petitions_status_check_d8676cb5 CHECK (status IN ('new', 'assigned', 'in_progress', 'answered', 'closed', 'rejected'))
);
CREATE INDEX IF NOT EXISTS petitions_org_status_due_idx ON petitions (organization_id, status, due_date);
CREATE INDEX IF NOT EXISTS petitions_org_received_idx ON petitions (organization_id, received_at);
CREATE INDEX IF NOT EXISTS petitions_assignee_idx ON petitions (assignee_id);

CREATE TABLE IF NOT EXISTS petition_events (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  petition_id      uuid NOT NULL,
  actor_id         uuid,
  type             varchar(20) NOT NULL,
  from_value       text,
  to_value         text,
  note             text,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT petition_events_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT petition_events_petition_id_petitions_id_fk FOREIGN KEY (petition_id) REFERENCES petitions(id) ON DELETE CASCADE,
  CONSTRAINT petition_events_actor_id_users_id_fk FOREIGN KEY (actor_id) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT petition_events_type_check_50ab0c09 CHECK (type IN ('registered', 'edited', 'assigned', 'started', 'due_changed', 'answered', 'reopened', 'closed', 'rejected'))
);
CREATE INDEX IF NOT EXISTS petition_events_petition_idx ON petition_events (petition_id, created_at);

CREATE TABLE IF NOT EXISTS petition_attachments (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  petition_id      uuid NOT NULL,
  stage            varchar(20) NOT NULL,
  file_name        varchar(255) NOT NULL,
  file_url         text NOT NULL,
  file_size        integer,
  mime_type        varchar(120),
  uploaded_by      uuid,
  created_at       timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT petition_attachments_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT petition_attachments_petition_id_petitions_id_fk FOREIGN KEY (petition_id) REFERENCES petitions(id) ON DELETE CASCADE,
  CONSTRAINT petition_attachments_uploaded_by_users_id_fk FOREIGN KEY (uploaded_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT petition_attachments_stage_check_e318a763 CHECK (stage IN ('petition', 'answer'))
);
CREATE INDEX IF NOT EXISTS petition_attachments_petition_idx ON petition_attachments (petition_id);

-- organization_modules.module_key CHECK: add 'petitions' (name carries a hash of the value list)
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_6d9b440e;
ALTER TABLE organization_modules DROP CONSTRAINT IF EXISTS organization_modules_module_key_check_5c7a4f29;
DO $$ BEGIN
  -- a later migration may already have installed a longer list: keep it
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'organization_modules'::regclass AND conname LIKE 'organization\_modules\_module\_key\_check%') THEN
    ALTER TABLE organization_modules ADD CONSTRAINT organization_modules_module_key_check_5c7a4f29 CHECK (module_key IN ('feed', 'announcements', 'chat', 'letters', 'requests', 'files', 'leave', 'work-schedule', 'briefings', 'tasks', 'plans', 'meetings', 'evaluations', 'review360', 'kpi', 'okr', 'org-values', 'quiz', 'crossword', 'wordsearch', 'surveys', 'badges', 'attendance', 'trips', 'policies', 'petitions'));
  END IF;
END $$;

-- uploads.module CHECK: add 'petitions' (files under private/uploads/petitions/<org>/)
ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_cf402124;
ALTER TABLE uploads DROP CONSTRAINT IF EXISTS uploads_module_check_faeaafdb;
DO $$ BEGIN
  -- a later migration may already have installed a longer list: keep it
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'uploads'::regclass AND conname LIKE 'uploads\_module\_check%') THEN
    ALTER TABLE uploads ADD CONSTRAINT uploads_module_check_faeaafdb CHECK (module IN ('chat', 'letters', 'briefings', 'announcements', 'tasks', 'service-requests', 'feed', 'quiz', 'repository', 'hr-docs', 'employee-photos', 'trips', 'policies', 'petitions'));
  END IF;
END $$;

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['petition_settings', 'petition_topics', 'petitions', 'petition_events', 'petition_attachments'] LOOP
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
