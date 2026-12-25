-- MP-22 part B — check sheets and inspections (ХАБЭА-н үзлэг): 4 new tables + RLS. Existing tables are not changed.
-- Order: run BEFORE the MP-22B image and AFTER mp22a-safety.sql (references hse_reports, hse_actions).
-- psql -v ON_ERROR_STOP=1 -f mp22b-inspections.sql
-- Matches src/db/schema/safety-inspections.ts (a later db:push reports "No changes"). Idempotent.
-- The new permission hse:inspect is added by `npx tsx scripts/backfill-permissions.ts`, not here.
-- Rollback (only together with the pre-MP-22B image; LOSES every check sheet and inspection, keeps the reports and actions made from them):
--   DROP TABLE IF EXISTS hse_inspection_answers, hse_inspections, hse_checklist_items, hse_checklists;
BEGIN;

CREATE TABLE IF NOT EXISTS hse_checklists (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  title varchar(200) NOT NULL,
  description text,
  is_active boolean NOT NULL DEFAULT true,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hse_checklists_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_checklists_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS hse_checklists_org_idx ON hse_checklists (organization_id, is_active);

CREATE TABLE IF NOT EXISTS hse_checklist_items (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  checklist_id uuid NOT NULL,
  section varchar(200) NOT NULL DEFAULT '',
  question varchar(400) NOT NULL,
  order_index integer NOT NULL,
  CONSTRAINT hse_checklist_items_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_checklist_items_checklist_id_hse_checklists_id_fk FOREIGN KEY (checklist_id) REFERENCES hse_checklists(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS hse_checklist_items_checklist_idx ON hse_checklist_items (checklist_id, order_index);

CREATE TABLE IF NOT EXISTS hse_inspections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  checklist_id uuid NOT NULL,
  title varchar(200) NOT NULL,
  org_unit_id uuid,
  location varchar(300) NOT NULL,
  inspected_on date NOT NULL,
  inspector_id uuid NOT NULL,
  status varchar(20) NOT NULL DEFAULT 'draft',
  finished_at timestamptz,
  report_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT hse_inspections_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_inspections_checklist_id_hse_checklists_id_fk FOREIGN KEY (checklist_id) REFERENCES hse_checklists(id) ON DELETE RESTRICT,
  CONSTRAINT hse_inspections_org_unit_id_org_units_id_fk FOREIGN KEY (org_unit_id) REFERENCES org_units(id) ON DELETE SET NULL,
  CONSTRAINT hse_inspections_inspector_id_users_id_fk FOREIGN KEY (inspector_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT hse_inspections_report_id_hse_reports_id_fk FOREIGN KEY (report_id) REFERENCES hse_reports(id) ON DELETE SET NULL,
  CONSTRAINT hse_inspections_finished_check CHECK ((status = 'finished') = (finished_at IS NOT NULL)),
  CONSTRAINT hse_inspections_status_check_bdb556ae CHECK (status IN ('draft', 'finished'))
);
CREATE INDEX IF NOT EXISTS hse_inspections_org_date_idx ON hse_inspections (organization_id, inspected_on);
CREATE INDEX IF NOT EXISTS hse_inspections_inspector_status_idx ON hse_inspections (inspector_id, status);
CREATE INDEX IF NOT EXISTS hse_inspections_checklist_idx ON hse_inspections (checklist_id);
CREATE INDEX IF NOT EXISTS hse_inspections_report_idx ON hse_inspections (report_id);

CREATE TABLE IF NOT EXISTS hse_inspection_answers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  inspection_id uuid NOT NULL,
  section varchar(200) NOT NULL DEFAULT '',
  question varchar(400) NOT NULL,
  order_index integer NOT NULL,
  answer varchar(10),
  note text,
  action_id uuid,
  CONSTRAINT hse_inspection_answers_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT hse_inspection_answers_inspection_id_hse_inspections_id_fk FOREIGN KEY (inspection_id) REFERENCES hse_inspections(id) ON DELETE CASCADE,
  CONSTRAINT hse_inspection_answers_action_id_hse_actions_id_fk FOREIGN KEY (action_id) REFERENCES hse_actions(id) ON DELETE SET NULL,
  CONSTRAINT hse_inspection_answers_answer_check_b6565048 CHECK (answer IN ('yes', 'no', 'na'))
);
CREATE INDEX IF NOT EXISTS hse_inspection_answers_inspection_idx ON hse_inspection_answers (inspection_id, order_index);
CREATE INDEX IF NOT EXISTS hse_inspection_answers_action_idx ON hse_inspection_answers (action_id);

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['hse_checklists', 'hse_checklist_items', 'hse_inspections', 'hse_inspection_answers'] LOOP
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
