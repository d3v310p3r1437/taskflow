-- RM-07 / D-52 batches 1, 2, 3a, 3b — production status check (READ-ONLY: runs inside BEGIN … ROLLBACK).
-- Run as the owner (superuser) — it switches to taskflow_app with SET LOCAL ROLE to see what the app sees:
--   docker exec -i taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < scripts/prod-status-check-rm07.sql
-- Before the SQL (P0): rls/force = f, policy = -, null_org = 0, privileges all t. Sections 3/4 are not
--   meaningful yet (no RLS: the app role sees every org's rows, so mismatches > 0 with 2+ orgs is normal).
-- Batch 2 adds 61 tables (column `batch` = 2): before its SQL they show the P0 values above while
--   batch 1 rows already show the W values.
-- Batch 3a adds 20 tables (batch = 3a); 6 of them have no organization_id — their org is taken from the
--   parent row (column org_expr), and null_org counts rows whose parent is missing (must be 0).
-- Batch 3b adds the identity tables (batch = 3b): users, organizations (org = its id), sessions/accounts
--   (org from users), role_permissions (shared = t: system-role permissions have no org — null_org counts
--   them and is NOT a stop criterion; the app role sees them in every org, section 4 expects that number).
--   Section 2: sessions/accounts carry column grants (8b) — sessions ins/upd = f and accounts del = f are normal.
-- After the SQL (W):   rls/force = t, policy = org_isolation (role_permissions: org_isolation_read,
--   org_isolation_write), mismatches = 0, section 4 app_n = expected.
BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE TEMP TABLE rm07_tables(t text PRIMARY KEY, batch text NOT NULL DEFAULT '1',
  org_expr text NOT NULL DEFAULT 'organization_id', shared bool NOT NULL DEFAULT false) ON COMMIT DROP;
INSERT INTO rm07_tables VALUES
  ('unit_types'),('org_units'),('positions'),('tasks'),('task_extension_requests'),
  ('meetings'),('meeting_assignments'),('meeting_assignment_targets'),
  ('shift_types'),('position_shift_types'),('position_allowed_shift_types'),('employee_shift_settings'),
  ('monthly_schedules'),('schedule_entries'),('announcements'),('public_holidays');
-- batch 2 (rm07-batch2-rls.sql)
INSERT INTO rm07_tables(t, batch) VALUES
  ('quiz_categories','2'),('quiz_questions','2'),('quiz_answers','2'),('quizzes','2'),('quiz_composition','2'),
  ('quiz_targets','2'),('quiz_attempts','2'),('quiz_attempt_questions','2'),('live_sessions','2'),('live_session_questions','2'),
  ('live_participants','2'),('live_answers','2'),('crossword_questions','2'),('crosswords','2'),('crossword_targets','2'),
  ('crossword_participants','2'),('crossword_placements','2'),('crossword_attempts','2'),('crossword_answers','2'),('wordsearch_words','2'),
  ('wordsearch_puzzles','2'),('wordsearch_placements','2'),('wordsearch_targets','2'),('wordsearch_participants','2'),('wordsearch_attempts','2'),
  ('wordsearch_found_words','2'),('surveys','2'),('survey_questions','2'),('survey_question_options','2'),('survey_targets','2'),
  ('survey_responses','2'),('survey_answers','2'),('okr_cycles','2'),('okr_objectives','2'),('okr_key_results','2'),
  ('okr_checkins','2'),('kpi_definitions','2'),('kpi_values','2'),('performance_evaluations','2'),('review_competencies','2'),
  ('review_cycles','2'),('review_subjects','2'),('review_assignments','2'),('review_answers','2'),('review_comments','2'),
  ('badge_definitions','2'),('badge_tiers','2'),('employee_badges','2'),('badge_history','2'),('user_badge_settings','2'),
  ('feed_posts','2'),('feed_post_media','2'),('feed_reactions','2'),('feed_comments','2'),('kudos_recipients','2'),
  ('feed_polls','2'),('feed_poll_options','2'),('feed_poll_votes','2'),('folders','2'),('folder_shares','2'),
  ('repository_files','2');
-- batch 3a (rm07-batch3a-rls.sql)
INSERT INTO rm07_tables(t, batch) VALUES
  ('conversations','3a'),('message_attachments','3a'),('message_reactions','3a'),('letter_recipients','3a'),
  ('letter_attachments','3a'),('letter_replies','3a'),('service_requests','3a'),('service_request_attachments','3a'),
  ('org_vision','3a'),('safety_briefings','3a'),('briefing_acknowledgments','3a'),('org_values','3a'),
  ('leave_overlap_rules','3a'),('leave_conflict_pairs','3a');
INSERT INTO rm07_tables(t, batch, org_expr) VALUES
  ('conversation_members','3a','(SELECT p.organization_id FROM conversations p WHERE p.id = conversation_id)'),
  ('announcement_targets','3a','(SELECT p.organization_id FROM announcements p WHERE p.id = announcement_id)'),
  ('announcement_reads','3a','(SELECT p.organization_id FROM announcements p WHERE p.id = announcement_id)'),
  ('announcement_reactions','3a','(SELECT p.organization_id FROM announcements p WHERE p.id = announcement_id)'),
  ('task_actions','3a','(SELECT p.organization_id FROM tasks p WHERE p.id = task_id)'),
  ('user_org_units','3a','(SELECT p.organization_id FROM org_units p WHERE p.id = org_unit_id)');
-- batch 3b (rm07-batch3b-rls.sql)
INSERT INTO rm07_tables(t, batch, org_expr) VALUES
  ('users','3b','organization_id'),
  ('organizations','3b','id'),
  ('sessions','3b','(SELECT p.organization_id FROM users p WHERE p.id = user_id)'),
  ('accounts','3b','(SELECT p.organization_id FROM users p WHERE p.id = user_id)');
INSERT INTO rm07_tables(t, batch, org_expr, shared) VALUES
  ('role_permissions','3b','(SELECT r.organization_id FROM roles r WHERE r.id = role_id)', true);

\echo '== 1. RLS state (relrowsecurity / relforcerowsecurity / policy) + rows without an organization'
CREATE TEMP TABLE rm07_state(t text, batch text, rls bool, force bool, policy text, null_org bigint, owner_total bigint) ON COMMIT DROP;
DO $$
DECLARE r record; n bigint; tot bigint;
BEGIN
  FOR r IN SELECT t, batch, org_expr FROM rm07_tables ORDER BY batch, t LOOP
    EXECUTE format('SELECT count(*) FILTER (WHERE %s IS NULL), count(*) FROM %I', r.org_expr, r.t) INTO n, tot;
    INSERT INTO rm07_state
      SELECT r.t, r.batch, c.relrowsecurity, c.relforcerowsecurity,
             coalesce((SELECT string_agg(p.policyname, ',') FROM pg_policies p WHERE p.tablename = r.t AND p.schemaname = 'public'), '-'),
             n, tot
      FROM pg_class c WHERE c.oid = format('public.%I', r.t)::regclass;
  END LOOP;
END $$;
SELECT * FROM rm07_state ORDER BY batch, t;

\echo '== 1b. user_org_units: user org <> org unit org (must be 0 before batch 3a — such rows fail WITH CHECK on any update)'
SELECT count(*) AS user_unit_org_mismatch
FROM user_org_units x JOIN users u ON u.id = x.user_id JOIN org_units o ON o.id = x.org_unit_id
WHERE u.organization_id <> o.organization_id;

\echo '== 1c. Batch-3a children: referenced user in another org than the parent (must be 0 before batch 3b)'
SELECT 'conversation_members' AS t, count(*) AS user_org_mismatch
  FROM conversation_members x JOIN users u ON u.id = x.user_id JOIN conversations p ON p.id = x.conversation_id
  WHERE u.organization_id <> p.organization_id
UNION ALL SELECT 'announcement_targets', count(*)
  FROM announcement_targets x JOIN users u ON u.id = x.user_id JOIN announcements p ON p.id = x.announcement_id
  WHERE u.organization_id <> p.organization_id
UNION ALL SELECT 'announcement_reads', count(*)
  FROM announcement_reads x JOIN users u ON u.id = x.user_id JOIN announcements p ON p.id = x.announcement_id
  WHERE u.organization_id <> p.organization_id
UNION ALL SELECT 'announcement_reactions', count(*)
  FROM announcement_reactions x JOIN users u ON u.id = x.user_id JOIN announcements p ON p.id = x.announcement_id
  WHERE u.organization_id <> p.organization_id;

\echo '== 2. App role (taskflow_app) privileges — all four must be true (3b sessions ins+upd / accounts del: f by design)'
SELECT batch, t,
       has_any_column_privilege('taskflow_app', format('public.%I', t), 'SELECT') AS sel,
       has_table_privilege('taskflow_app', format('public.%I', t), 'INSERT') AS ins,
       has_any_column_privilege('taskflow_app', format('public.%I', t), 'UPDATE') AS upd,
       has_table_privilege('taskflow_app', format('public.%I', t), 'DELETE') AS del
FROM rm07_tables ORDER BY batch, t;

\echo '== 3. Parity: rows the app role sees per organization (app.org_id) vs the owner — mismatches must be 0'
CREATE TEMP TABLE rm07_parity(org uuid, t text, owner_n bigint, app_n bigint) ON COMMIT DROP;
CREATE TEMP TABLE rm07_noorg(t text, app_n bigint, expected bigint) ON COMMIT DROP;
DO $$
DECLARE o record; r record; own bigint; app bigint; shared_n bigint;
BEGIN
  FOR r IN SELECT t, org_expr, shared FROM rm07_tables LOOP
    -- shared rows (no organization, e.g. system-role permissions) are visible in every context
    shared_n := 0;
    IF r.shared THEN EXECUTE format('SELECT count(*) FROM %I WHERE %s IS NULL', r.t, r.org_expr) INTO shared_n; END IF;
    -- no organization context: the app role must see nothing once RLS is on
    PERFORM set_config('app.org_id', '', true);
    EXECUTE 'SET LOCAL ROLE taskflow_app';
    EXECUTE format('SELECT count(*) FROM %I', r.t) INTO app;
    EXECUTE 'RESET ROLE';
    INSERT INTO rm07_noorg VALUES (r.t, app, shared_n);
    FOR o IN SELECT id FROM organizations LOOP
      EXECUTE format('SELECT count(*) FROM %I WHERE %s = $1', r.t, r.org_expr) INTO own USING o.id;
      own := own + shared_n;
      PERFORM set_config('app.org_id', o.id::text, true);
      EXECUTE 'SET LOCAL ROLE taskflow_app';
      EXECUTE format('SELECT count(*) FROM %I', r.t) INTO app;
      EXECUTE 'RESET ROLE';
      INSERT INTO rm07_parity VALUES (o.id, r.t, own, app);
    END LOOP;
  END LOOP;
  PERFORM set_config('app.org_id', '', true);
END $$;
SELECT b.batch, count(*) FILTER (WHERE owner_n <> app_n) AS mismatches,
       count(DISTINCT org) AS orgs, sum(owner_n) AS owner_rows, sum(app_n) AS app_rows
FROM rm07_parity p JOIN rm07_tables b USING (t) GROUP BY b.batch ORDER BY b.batch;
SELECT b.batch, p.t, o.name, p.owner_n, p.app_n FROM rm07_parity p JOIN rm07_tables b USING (t) JOIN organizations o ON o.id = p.org
WHERE p.owner_n <> p.app_n ORDER BY 1, 2, 3;

\echo '== 4. App role WITHOUT app.org_id (after the SQL: app_n = expected — 0 except shared rows)'
SELECT b.batch, n.t, n.app_n, n.expected FROM rm07_noorg n JOIN rm07_tables b USING (t) ORDER BY 1, 2;

\echo '== 5. Connections'
SELECT usename, state, count(*) FROM pg_stat_activity WHERE datname = current_database() GROUP BY 1, 2 ORDER BY 1, 2;

ROLLBACK;
