-- Phase 4.7 (user-approved 2026-11-18): QUIZ-005 attempt snapshot, QUIZ-008 dynamic compliance audience,
-- CW-002 stuck crossword attempts, SURV-003 auto-close. Run after a backup, in one transaction,
-- BEFORE starting the new app version. Dry-run first:
--   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/quiz-games-4.7.ts
-- Dev/CI: `npm run db:push` (schema only) — data steps below are idempotent.

BEGIN;

-- 1. Schema ------------------------------------------------------------------------------------
-- QUIZ-005 / Q-14: points + correct answer frozen when an attempt is submitted.
ALTER TABLE quiz_attempt_questions
  ADD COLUMN IF NOT EXISTS points_possible integer,
  ADD COLUMN IF NOT EXISTS correct_answer_id uuid;

-- QUIZ-008 / Q-32: raw audience selection + new-hire grace days for compliance quizzes.
ALTER TABLE quizzes
  ADD COLUMN IF NOT EXISTS audience_selection jsonb,
  ADD COLUMN IF NOT EXISTS compliance_grace_days integer;

-- 2. QUIZ-005 backfill: finished attempts (standard/compliance/practice) get a snapshot from the
--    best available evidence. Correct rows: their earned points and the chosen answer. Other rows:
--    the question's current points and current correct answer. Stored attempt score/max/percentage/
--    passed are NOT changed (Q-14). The dry-run lists attempts whose snapshot sum differs from max_score.
UPDATE quiz_attempt_questions aq
SET points_possible = CASE WHEN aq.is_correct THEN aq.points_earned ELSE q.points END,
    correct_answer_id = CASE
      WHEN aq.is_correct AND aq.selected_answer_id IS NOT NULL THEN aq.selected_answer_id
      ELSE (SELECT a.id FROM quiz_answers a WHERE a.question_id = aq.question_id AND a.is_correct LIMIT 1)
    END
FROM quiz_questions q, quiz_attempts t
WHERE q.id = aq.question_id AND t.id = aq.attempt_id
  AND t.status IN ('submitted', 'expired')
  AND aq.points_possible IS NULL;

-- 3. CW-002 / Q-17: in_progress attempts left on already-closed crosswords (the old sweep skipped
--    empty drafts) are finished with 0 points, like the new close sweep.
UPDATE crossword_attempts ca
SET status = 'submitted', submitted_at = now(), auto_finished = true, draft_answers = NULL,
    score = 0, base_score = 0, time_bonus = 0, correct_letters_count = 0,
    total_letters_count = (SELECT coalesce(sum(length(p.word)), 0) FROM crossword_placements p
                           WHERE p.crossword_id = c.id AND p.placed)
FROM crosswords c
WHERE c.id = ca.crossword_id AND c.status = 'closed' AND ca.status = 'in_progress';

-- 4. SURV-003 / Q-48: published surveys past closes_at become closed (the app also does this lazily).
UPDATE surveys SET status = 'closed', updated_at = now()
WHERE status = 'published' AND closes_at IS NOT NULL AND closes_at < now();

COMMIT;

-- Rollback (schema only; data steps 3–4 are business-rule corrections, step 2 only fills NULLs):
--   ALTER TABLE quizzes DROP COLUMN IF EXISTS compliance_grace_days, DROP COLUMN IF EXISTS audience_selection;
--   ALTER TABLE quiz_attempt_questions DROP COLUMN IF EXISTS correct_answer_id, DROP COLUMN IF EXISTS points_possible;
