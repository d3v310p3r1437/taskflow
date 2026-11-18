-- Phase 4.4 (user-approved 2026-11-18). Run after a backup, in one transaction, BEFORE starting
-- the new app version. Dev/CI get the same via `npm run db:push`.

BEGIN;

-- 4.4a / Q-41: minimum months between two annual leaves — organization setting, 0 = off (default)
ALTER TABLE organizations ADD COLUMN IF NOT EXISTS leave_min_gap_months integer NOT NULL DEFAULT 0;

COMMIT;

-- Rollback:
--   ALTER TABLE organizations DROP COLUMN IF EXISTS leave_min_gap_months;
