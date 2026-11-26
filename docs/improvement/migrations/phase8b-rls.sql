-- Phase 8b RLS stage 2 (D-24 / D-39 / D-44 (б)): HR tables.
-- Prerequisite: phase3-rls.sql (role taskflow_app NOBYPASSRLS + grants) already applied.
-- Deploy order: the 8b image FIRST (every HR query runs inside withOrg), THEN this SQL.
-- Rollback order: the rollback block below FIRST, then (if needed) the previous image.
-- The same policies are declared in src/db/schema (orgIsolation()) so drizzle-kit push keeps them;
-- FORCE is set only here (drizzle-kit does not manage it). Idempotent.
BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'employee_profiles','employee_education','employee_trainings','employee_competencies',
    'employee_languages','employment_history','employee_appointments','employee_leaves',
    'employee_family','employee_military','employee_awards','employee_legal_records',
    'employee_works','employee_children','employee_change_requests','employee_disability_records'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON %I
      USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
      WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;

COMMIT;

-- Rollback:
-- DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY[
--   'employee_profiles','employee_education','employee_trainings','employee_competencies',
--   'employee_languages','employment_history','employee_appointments','employee_leaves',
--   'employee_family','employee_military','employee_awards','employee_legal_records',
--   'employee_works','employee_children','employee_change_requests','employee_disability_records'
-- ] LOOP
--   EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
--   EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t);
--   EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t); END LOOP; END $$;
