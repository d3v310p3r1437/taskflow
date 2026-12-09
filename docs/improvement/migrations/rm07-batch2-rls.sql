-- RM-07 / D-52 batch 2: RLS on 61 engagement tables (quiz + live quiz, crossword, wordsearch, survey,
-- OKR, KPI, performance evaluations, 360° reviews, badges, feed, file repository).
-- Prerequisite: the RM-07 batch-2 IMAGE (live quiz tick / wordsearch broadcast / daily badge job /
-- instrumentation scoped with asOrg or dbSystem). With the older image the live quiz tick and the
-- wordsearch leaderboard broadcast see 0 rows — deploy the image FIRST, then run this file.
-- Policies are also declared in src/db/schema (orgIsolation()) so drizzle-kit push keeps them;
-- FORCE is set only here. Idempotent. Rollback: rm07-batch2-rls-rollback.sql.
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
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON %I
      USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
      WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;

COMMIT;
