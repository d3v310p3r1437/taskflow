-- Phase 4.3 HR-009 (Q-37, user-approved 2026-11-17). No schema change. Run after a backup.
-- FIRST the read-only report — cases C/D (conflicts) are resolved by HR by hand, never here:
--   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/hr-009-hunii-oron-tur.ts
-- Dev/CI: npx tsx scripts/dry-run/hr-009-hunii-oron-tur.ts --apply

BEGIN;

-- Case A: a current hunii_oron_tur appointment is the person's main job → give them a primary unit
-- when they have none and no other current primary appointment.
INSERT INTO user_org_units (user_id, org_unit_id, position_id, is_primary, is_manager)
SELECT DISTINCT ON (ep.user_id) ep.user_id, ea.org_unit_id, ea.position_id, true, false
FROM employee_appointments ea
JOIN employee_profiles ep ON ep.id = ea.employee_id
WHERE ea.is_current
  AND ea.appointment_subtype = 'hunii_oron_tur'
  AND ea.org_unit_id IS NOT NULL
  AND ep.user_id IS NOT NULL
  AND NOT EXISTS (SELECT 1 FROM user_org_units u WHERE u.user_id = ep.user_id AND u.is_primary)
  AND NOT EXISTS (
    SELECT 1 FROM employee_appointments ea2
    WHERE ea2.employee_id = ea.employee_id AND ea2.is_current AND ea2.id <> ea.id
      AND (ea2.appointment_subtype IS NULL OR ea2.appointment_subtype IN ('undsen','geree','turshilt'))
  )
ORDER BY ep.user_id, ea.appointed_date DESC NULLS LAST;

COMMIT;

-- Rollback: the inserted rows are not marked; take the user ids from the dry-run report (case A)
-- and DELETE FROM user_org_units WHERE is_primary AND user_id IN (...).
