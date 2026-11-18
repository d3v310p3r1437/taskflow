-- Phase 4.8 (user-approved 2026-11-18): ANN-005 / Q-30 "include sub-units" for unit-targeted
-- announcements. Run after a backup, in one transaction, BEFORE starting the new app version.
-- Dev/CI: `npm run db:push`. Then sync permissions (announcement:manage:unit, D-29):
--   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/rbac-catalog-sync.ts  →  npx tsx scripts/backfill-permissions.ts

BEGIN;

-- Existing rows default to false = previous behaviour (direct members of the unit only).
ALTER TABLE announcement_targets
  ADD COLUMN IF NOT EXISTS include_subunits boolean NOT NULL DEFAULT false;

COMMIT;

-- Rollback:
--   ALTER TABLE announcement_targets DROP COLUMN IF EXISTS include_subunits;
