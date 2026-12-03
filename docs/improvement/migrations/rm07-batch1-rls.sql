-- RM-07 / D-52 batch 1: RLS on 16 core tables (structure, tasks, meetings, schedule, announcements,
-- public holidays). Prerequisite: the RM-07 step-0 image (db routes every query to the request
-- organization's pool with app.org_id as a startup parameter) — WITHOUT it these tables return 0 rows.
-- Policies are also declared in src/db/schema (orgIsolation()) so drizzle-kit push keeps them;
-- FORCE is set only here. Idempotent. Rollback block below.
BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'unit_types','org_units','positions',
    'tasks','task_extension_requests',
    'meetings','meeting_assignments','meeting_assignment_targets',
    'shift_types','position_shift_types','position_allowed_shift_types','employee_shift_settings',
    'monthly_schedules','schedule_entries',
    'announcements','public_holidays'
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

-- Rollback (fast, no image change):
-- DO $$ DECLARE t text; BEGIN FOREACH t IN ARRAY ARRAY[
--   'unit_types','org_units','positions','tasks','task_extension_requests',
--   'meetings','meeting_assignments','meeting_assignment_targets',
--   'shift_types','position_shift_types','position_allowed_shift_types','employee_shift_settings',
--   'monthly_schedules','schedule_entries','announcements','public_holidays'
-- ] LOOP
--   EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
--   EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t);
--   EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t); END LOOP; END $$;
