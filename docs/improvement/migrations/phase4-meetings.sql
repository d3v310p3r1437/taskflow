-- Phase 4.5 / MEET-004 (Q-45), user-approved 2026-11-18. Run after a backup, in one transaction,
-- BEFORE starting the new app version (the app filters on these columns). Dev/CI: `npm run db:push`.
-- Report first (read-only, no dependency on these columns):
--   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/meeting-scores-4.5.ts

BEGIN;

-- Soft delete: a meeting/assignment with evaluated scores cannot be deleted; readers filter deleted_at IS NULL.
-- Constraint names match drizzle-kit so a later db:push sees no diff.
ALTER TABLE meetings
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by uuid;
ALTER TABLE meetings DROP CONSTRAINT IF EXISTS meetings_deleted_by_users_id_fk;
ALTER TABLE meetings ADD CONSTRAINT meetings_deleted_by_users_id_fk
  FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;

ALTER TABLE meeting_assignments
  ADD COLUMN IF NOT EXISTS deleted_at timestamptz,
  ADD COLUMN IF NOT EXISTS deleted_by uuid;
ALTER TABLE meeting_assignments DROP CONSTRAINT IF EXISTS meeting_assignments_deleted_by_users_id_fk;
ALTER TABLE meeting_assignments ADD CONSTRAINT meeting_assignments_deleted_by_users_id_fk
  FOREIGN KEY (deleted_by) REFERENCES users(id) ON DELETE SET NULL;

COMMIT;

-- No data change: existing rows stay live (deleted_at NULL). Previously hard-deleted meetings are gone
-- and cannot be restored. The 'approved' target status is dropped from code only (dry-run item 4 must be 0);
-- the approved_at column is removed in phase 8.

-- Rollback (only before any soft delete happened, otherwise deleted rows become visible again):
--   ALTER TABLE meeting_assignments DROP COLUMN IF EXISTS deleted_by, DROP COLUMN IF EXISTS deleted_at;
--   ALTER TABLE meetings DROP COLUMN IF EXISTS deleted_by, DROP COLUMN IF EXISTS deleted_at;
