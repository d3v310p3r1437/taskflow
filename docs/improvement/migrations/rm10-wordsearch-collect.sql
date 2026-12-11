-- RM-10 / Q-59 — word search word collection: puzzle status "collecting", word_source,
-- collection_closes_at + wordsearch_submissions (RLS).
-- Order: run BEFORE the RM-10 image (the old image ignores the new columns/table; the wider
-- status CHECK still accepts every old value). Idempotent.
-- psql -v ON_ERROR_STOP=1 -f rm10-wordsearch-collect.sql
-- Matches src/db/schema/wordsearch.ts (a later db:push reports "No changes").
-- Rollback (only together with the pre-RM-10 image, and only if no puzzle is still "collecting"):
--   BEGIN;
--   DROP TABLE IF EXISTS wordsearch_submissions;
--   ALTER TABLE wordsearch_puzzles DROP CONSTRAINT IF EXISTS wordsearch_puzzles_status_check_70a3441a;
--   ALTER TABLE wordsearch_puzzles ADD CONSTRAINT wordsearch_puzzles_status_check_ac80797e
--     CHECK (status IN ('draft', 'published', 'closed'));
--   ALTER TABLE wordsearch_puzzles DROP COLUMN IF EXISTS word_source, DROP COLUMN IF EXISTS collection_closes_at;
--   COMMIT;
BEGIN;

ALTER TABLE wordsearch_puzzles ADD COLUMN IF NOT EXISTS word_source varchar(10) NOT NULL DEFAULT 'bank';
ALTER TABLE wordsearch_puzzles ADD COLUMN IF NOT EXISTS collection_closes_at timestamptz;

-- Status list gained "collecting": the CHECK name carries a hash of the list (statusCheck).
ALTER TABLE wordsearch_puzzles DROP CONSTRAINT IF EXISTS wordsearch_puzzles_status_check_ac80797e;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wordsearch_puzzles_status_check_70a3441a') THEN
    ALTER TABLE wordsearch_puzzles ADD CONSTRAINT wordsearch_puzzles_status_check_70a3441a
      CHECK (status IN ('collecting', 'draft', 'published', 'closed'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'wordsearch_puzzles_word_source_check_275f0c0d') THEN
    ALTER TABLE wordsearch_puzzles ADD CONSTRAINT wordsearch_puzzles_word_source_check_275f0c0d
      CHECK (word_source IN ('bank', 'collect'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS wordsearch_submissions (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  puzzle_id        uuid NOT NULL,
  user_id          uuid NOT NULL,
  word             varchar(255) NOT NULL,
  word_normalized  varchar(255) NOT NULL,
  status           varchar(10) NOT NULL DEFAULT 'pending',
  reviewed_by      uuid,
  reviewed_at      timestamptz,
  created_at       timestamptz NOT NULL DEFAULT now(),
  -- FK names match drizzle (<table>_<col>_<ref>_id_fk) so a later db:push reports no changes
  CONSTRAINT wordsearch_submissions_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT wordsearch_submissions_puzzle_id_wordsearch_puzzles_id_fk FOREIGN KEY (puzzle_id) REFERENCES wordsearch_puzzles(id) ON DELETE CASCADE,
  CONSTRAINT wordsearch_submissions_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT wordsearch_submissions_reviewed_by_users_id_fk FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL,
  CONSTRAINT wordsearch_submissions_puzzle_user_word_uniq UNIQUE (puzzle_id, user_id, word_normalized),
  CONSTRAINT wordsearch_submissions_status_check_2e71eee3 CHECK (status IN ('pending', 'approved', 'rejected'))
);
CREATE INDEX IF NOT EXISTS wordsearch_submissions_puzzle_idx ON wordsearch_submissions (puzzle_id, word_normalized);

ALTER TABLE wordsearch_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE wordsearch_submissions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation ON wordsearch_submissions;
CREATE POLICY org_isolation ON wordsearch_submissions
  USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON wordsearch_submissions TO taskflow_app;

COMMIT;
