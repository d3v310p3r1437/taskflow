-- RM-08 (U-16, 2026-12-11): word search «race» mode.
-- Additive only — existing puzzles keep mode 'classic', existing finds race_claim = false.
-- Run BEFORE deploying the image (the new code selects these columns):
--   docker exec -i taskflow-db psql -U taskflow -d taskflow -v ON_ERROR_STOP=1 < docs/improvement/migrations/rm08-wordsearch-race.sql
-- Re-runnable. Names match src/db/schema/wordsearch.ts so a later db:push reports "No changes".
-- Rollback (only after rolling the image back): see the end of this file.

BEGIN;

ALTER TABLE wordsearch_puzzles ADD COLUMN IF NOT EXISTS mode varchar(10) NOT NULL DEFAULT 'classic';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wordsearch_puzzles_mode_check_f975d000') THEN
    ALTER TABLE wordsearch_puzzles
      ADD CONSTRAINT wordsearch_puzzles_mode_check_f975d000 CHECK (mode IN ('classic', 'race'));
  END IF;
END $$;

ALTER TABLE wordsearch_found_words ADD COLUMN IF NOT EXISTS race_claim boolean NOT NULL DEFAULT false;
-- Empty table side of the partial index today (no race puzzles yet) — cheap to build.
CREATE UNIQUE INDEX IF NOT EXISTS wordsearch_found_words_race_claim_uniq
  ON wordsearch_found_words USING btree (placement_id) WHERE race_claim;

COMMIT;

-- Rollback:
--   DROP INDEX IF EXISTS wordsearch_found_words_race_claim_uniq;
--   ALTER TABLE wordsearch_found_words DROP COLUMN IF EXISTS race_claim;
--   ALTER TABLE wordsearch_puzzles DROP CONSTRAINT IF EXISTS wordsearch_puzzles_mode_check_f975d000;
--   ALTER TABLE wordsearch_puzzles DROP COLUMN IF EXISTS mode;
