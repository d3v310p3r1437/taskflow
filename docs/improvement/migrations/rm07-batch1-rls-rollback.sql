-- RM-07 / D-52 batch 1 — ROLLBACK of rm07-batch1-rls.sql (seconds, no image change, no data change).
-- Same block as the commented one at the end of rm07-batch1-rls.sql, as a file so it can be run under
-- pressure without editing. Afterwards the 16 tables behave as before batch 1 (app-level filtering only).
-- Re-apply later with rm07-batch1-rls.sql (idempotent).
--
-- NOTE: drizzle-kit push (dev/CI) would re-create the org_isolation policies from src/db/schema —
-- harmless with RLS disabled; production does not run push.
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
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

COMMIT;
