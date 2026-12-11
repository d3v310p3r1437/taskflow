-- RM-05 (Q-56, 2026-12-11): concessional retirement basis (НДСОТТХ 2023, 5.1.2–5.1.7).
-- Additive only — every existing profile gets pension_basis 'general' (= current 5.1.1 rule).
-- Run BEFORE deploying the image (the new code selects these columns):
--   docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm05-pension-basis.sql
-- Re-runnable. Names match src/db/schema/employee-profiles.ts so a later db:push reports "No changes".
-- Rollback (only after rolling the image back): see the end of this file.

BEGIN;

ALTER TABLE employee_profiles ADD COLUMN IF NOT EXISTS pension_basis varchar(10) NOT NULL DEFAULT 'general';
ALTER TABLE employee_profiles ADD COLUMN IF NOT EXISTS pension_eligible_date date;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'employee_profiles_pension_basis_check_c1c6b530') THEN
    ALTER TABLE employee_profiles
      ADD CONSTRAINT employee_profiles_pension_basis_check_c1c6b530
      CHECK (pension_basis IN ('general', '5.1.2', '5.1.3', '5.1.4', '5.1.5', '5.1.6', '5.1.7'));
  END IF;
END $$;

COMMIT;

-- Rollback:
--   ALTER TABLE employee_profiles DROP CONSTRAINT IF EXISTS employee_profiles_pension_basis_check_c1c6b530;
--   ALTER TABLE employee_profiles DROP COLUMN IF EXISTS pension_eligible_date;
--   ALTER TABLE employee_profiles DROP COLUMN IF EXISTS pension_basis;
