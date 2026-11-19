-- Phase 4.2 (user-approved 2026-11-14). Run after a backup, in one transaction.
-- Dev/CI get the same via `npm run db:push` (columns) + scripts/dry-run/email-normalize.ts --apply.

BEGIN;

-- D-26: per-user sign-in lockout (5 wrong passwords → 15 minutes)
ALTER TABLE users ADD COLUMN IF NOT EXISTS failed_login_count integer NOT NULL DEFAULT 0;
ALTER TABLE users ADD COLUMN IF NOT EXISTS locked_until timestamptz;

-- AUTH-006: e-mails are stored trimmed + lower-case.
-- FIRST run the read-only report and resolve any duplicates it lists:
--   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/email-normalize.ts
-- This statement aborts (unique violation on users.email) if a duplicate is left.
UPDATE users SET email = lower(trim(email)), updated_at = now() WHERE email <> lower(trim(email));

COMMIT;

-- Rollback:
--   ALTER TABLE users DROP COLUMN IF EXISTS failed_login_count;
--   ALTER TABLE users DROP COLUMN IF EXISTS locked_until;
--   (e-mail normalization is not reverted — original casing is not needed for sign-in)
