-- RM-10b — word search collection: per-puzzle word limits + submitters auto-join.
-- Production order: this SQL first, then the new image (the code reads collect_min_words/collect_max_words).
-- Idempotent: safe to run twice.
--
-- Rollback (after rolling the image back to pre-rm10b):
--   ALTER TABLE wordsearch_puzzles DROP CONSTRAINT IF EXISTS wordsearch_puzzles_collect_words_range;
--   ALTER TABLE wordsearch_puzzles DROP COLUMN IF EXISTS collect_min_words;
--   ALTER TABLE wordsearch_puzzles DROP COLUMN IF EXISTS collect_max_words;
--   (participants added by the backfill below stay — they are ordinary joins.)

BEGIN;

ALTER TABLE wordsearch_puzzles ADD COLUMN IF NOT EXISTS collect_min_words integer NOT NULL DEFAULT 3;
ALTER TABLE wordsearch_puzzles ADD COLUMN IF NOT EXISTS collect_max_words integer NOT NULL DEFAULT 5;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wordsearch_puzzles_collect_words_range') THEN
    ALTER TABLE wordsearch_puzzles ADD CONSTRAINT wordsearch_puzzles_collect_words_range
      CHECK (collect_min_words >= 1 AND collect_max_words <= 10 AND collect_min_words <= collect_max_words);
  END IF;
END $$;

-- Submitting words now joins the puzzle: join everyone who already submitted — only while the
-- grid does not exist yet (collecting / draft). A published puzzle is left alone: its registration
-- may be over, and the admin may have removed someone on purpose.
DO $$
DECLARE n integer;
BEGIN
  INSERT INTO wordsearch_participants (puzzle_id, organization_id, user_id)
  SELECT DISTINCT s.puzzle_id, s.organization_id, s.user_id
  FROM wordsearch_submissions s
  JOIN wordsearch_puzzles p ON p.id = s.puzzle_id
   AND p.word_source = 'collect' AND p.status IN ('collecting', 'draft')
  ON CONFLICT (puzzle_id, user_id) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RAISE NOTICE 'rm10b backfill: % participant(s) added', n;
END $$;

COMMIT;
