-- RM-01b — composite score config: evaluation_criteria (weights) + grade_scale (A–F) (+ RLS).
-- Order: run BEFORE the RM-01b image. No new permissions (evaluation-config:* already exist).
-- psql -v ON_ERROR_STOP=1 -f rm01b-evaluation-config.sql
-- Matches src/db/schema/evaluation-config.ts (a later db:push reports "No changes"). Idempotent.
-- Pre-check: the stale migration 0010 once defined tables with these names (enum-typed key/grade).
-- If such an OLD table exists the DO block stops instead of mixing two shapes.
-- Rollback (only together with the pre-RM-01b image):
--   BEGIN; DROP TABLE IF EXISTS evaluation_criteria, grade_scale; COMMIT;
BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public'
             AND ((table_name = 'evaluation_criteria' AND column_name = 'key') OR (table_name = 'grade_scale' AND column_name = 'grade'))
             AND data_type = 'USER-DEFINED') THEN
    RAISE EXCEPTION 'rm01b: an old evaluation_criteria / grade_scale table exists (enum columns) — stop and check it first';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS evaluation_criteria (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  key             varchar(30) NOT NULL,
  weight          numeric(5, 2) NOT NULL,
  order_index     integer NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT evaluation_criteria_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT evaluation_criteria_org_key_unique UNIQUE (organization_id, key),
  CONSTRAINT evaluation_criteria_weight_range CHECK (weight >= 0 AND weight <= 100),
  CONSTRAINT evaluation_criteria_key_check_b079f2af CHECK (key IN ('plan_fulfillment', 'meeting_assignments'))
);

CREATE TABLE IF NOT EXISTS grade_scale (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  grade           varchar(1) NOT NULL,
  min_score       integer NOT NULL,
  max_score       integer NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT grade_scale_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT grade_scale_org_grade_unique UNIQUE (organization_id, grade),
  CONSTRAINT grade_scale_range CHECK (min_score >= 0 AND max_score <= 100 AND min_score <= max_score),
  CONSTRAINT grade_scale_grade_check_65f0a50d CHECK (grade IN ('A', 'B', 'C', 'D', 'F'))
);

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['evaluation_criteria', 'grade_scale'] LOOP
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
