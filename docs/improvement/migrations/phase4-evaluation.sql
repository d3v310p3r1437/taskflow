-- Phase 4.6a / EVAL-006 (user-approved 2026-11-18). Run after a backup, in one transaction,
-- BEFORE starting the new app version. Dev/CI: `npm run db:push`.

BEGIN;

-- References (KPI, meetings, OKR, …) frozen when an evaluation is finalized; completed evaluations show these.
ALTER TABLE performance_evaluations
  ADD COLUMN IF NOT EXISTS reference_snapshot jsonb,
  ADD COLUMN IF NOT EXISTS reference_snapshot_at timestamptz;

COMMIT;

-- No backfill: evaluations completed before this release have no snapshot and keep showing live
-- references (the page labels frozen ones with their date). Re-finalizing (after reopen) stores one.

-- Rollback:
--   ALTER TABLE performance_evaluations DROP COLUMN IF EXISTS reference_snapshot_at, DROP COLUMN IF EXISTS reference_snapshot;
