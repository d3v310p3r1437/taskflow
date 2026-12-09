-- RM-07 / D-52 batch 2 — ROLLBACK of rm07-batch2-rls.sql (seconds, no image change, no data change).
-- Afterwards the 61 tables behave as before batch 2 (app-level filtering only); the batch-2 image
-- keeps working without RLS (asOrg / dbSystem are harmless then). Batch 1 is not touched.
-- Re-apply later with rm07-batch2-rls.sql (idempotent).
--
-- NOTE: drizzle-kit push (dev/CI) would re-create the org_isolation policies from src/db/schema —
-- harmless with RLS disabled; production does not run push.
BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'quiz_categories','quiz_questions','quiz_answers','quizzes','quiz_composition','quiz_targets',
    'quiz_attempts','quiz_attempt_questions',
    'live_sessions','live_session_questions','live_participants','live_answers',
    'crossword_questions','crosswords','crossword_targets','crossword_participants','crossword_placements',
    'crossword_attempts','crossword_answers',
    'wordsearch_words','wordsearch_puzzles','wordsearch_placements','wordsearch_targets',
    'wordsearch_participants','wordsearch_attempts','wordsearch_found_words',
    'surveys','survey_questions','survey_question_options','survey_targets','survey_responses','survey_answers',
    'okr_cycles','okr_objectives','okr_key_results','okr_checkins',
    'kpi_definitions','kpi_values',
    'performance_evaluations',
    'review_competencies','review_cycles','review_subjects','review_assignments','review_answers','review_comments',
    'badge_definitions','badge_tiers','employee_badges','badge_history','user_badge_settings',
    'feed_posts','feed_post_media','feed_reactions','feed_comments','kudos_recipients',
    'feed_polls','feed_poll_options','feed_poll_votes',
    'folders','folder_shares','repository_files'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

COMMIT;
