-- READ-ONLY: production DB — 8a-гийн SQL хэрэглэгдсэн эсэх ба 8b-ийн одоогийн төлөв (PRODUCTION_ROLLOUT_8b.md P0/W).
-- Зөвхөн SELECT (транзакц READ ONLY) — юу ч өөрчлөхгүй.
--   docker exec -i taskflow-db psql -U taskflow -d taskflow -X -A -F ' | ' < scripts/prod-status-check-8b.sql
-- Гаралтыг бүтнээр нь Claude-д өгнө (нууц үг, имэйл гарахгүй — зөвхөн тоо, тийм/үгүй).
\pset footer off
BEGIN TRANSACTION READ ONLY;

\echo '== 8a: phase8-indexes.sql (39 хүлээгдэнэ)'
SELECT '8a index байгаа' AS check, count(*)::text AS result FROM pg_indexes WHERE schemaname = 'public' AND indexname IN ('notifications_user_created_idx','notifications_user_unread_idx','tasks_assignee_status_idx','tasks_assigned_by_idx','tasks_org_unit_idx','user_org_units_user_idx','user_org_units_unit_idx','sessions_user_idx','accounts_user_idx','users_org_idx','employee_profiles_org_idx','letter_recipients_user_idx','letters_sender_sent_idx','employee_change_requests_org_status_idx','annual_leave_requests_org_status_idx','annual_leave_requests_employee_idx','audit_logs_actor_idx','announcement_reads_user_idx','employee_appointments_employee_idx','employment_history_employee_idx','quiz_attempts_user_idx','quiz_targets_user_idx','live_participants_user_idx','crossword_attempts_user_idx','crossword_targets_user_idx','crossword_participants_user_idx','wordsearch_attempts_user_idx','wordsearch_targets_user_idx','wordsearch_participants_user_idx','survey_responses_user_idx','kpi_values_user_idx','feed_reactions_user_idx','feed_poll_votes_user_idx','kudos_recipients_user_idx','announcement_targets_user_idx','announcement_reactions_user_idx','message_reactions_user_idx','schedule_entries_employee_idx','performance_evaluations_employee_idx');
SELECT '8a INVALID index (0 байх ёстой)' AS check, count(*)::text AS result FROM pg_index WHERE NOT indisvalid;

\echo '== 8a: phase8-integrity.sql (23 constraint + 1 unique index хүлээгдэнэ)'
SELECT '8a constraint байгаа' AS check, count(*)::text AS result FROM pg_constraint WHERE conname IN ('annual_leave_requests_status_check_b0117534','crossword_attempts_status_check_67666f95','crosswords_status_check_ac80797e','live_sessions_status_check_1c0e79e3','mat_assignment_id_fk','meeting_assignment_targets_status_check_aa9abcc5','monthly_schedules_status_check_ae02e6c7','okr_cycles_status_check_528c21be','okr_objectives_status_check_f0690b5b','performance_evaluations_status_check_711a5b94','quiz_attempts_status_check_42f7d870','quizzes_status_check_ac80797e','review_cycles_status_check_528c21be','service_requests_status_check_46361693','surveys_status_check_ac80797e','task_actions_actor_id_users_id_fk','task_extension_requests_requested_by_users_id_fk','task_extension_requests_status_check_2e71eee3','tasks_assigned_by_users_id_fk','tasks_assigned_to_users_id_fk','tasks_status_check_e033bbf5','wordsearch_attempts_status_check_67666f95','wordsearch_puzzles_status_check_ac80797e');
SELECT '8a constraint VALIDATE хийгдээгүй (0)' AS check, count(*)::text AS result FROM pg_constraint WHERE conname IN ('annual_leave_requests_status_check_b0117534','crossword_attempts_status_check_67666f95','crosswords_status_check_ac80797e','live_sessions_status_check_1c0e79e3','mat_assignment_id_fk','meeting_assignment_targets_status_check_aa9abcc5','monthly_schedules_status_check_ae02e6c7','okr_cycles_status_check_528c21be','okr_objectives_status_check_f0690b5b','performance_evaluations_status_check_711a5b94','quiz_attempts_status_check_42f7d870','quizzes_status_check_ac80797e','review_cycles_status_check_528c21be','service_requests_status_check_46361693','surveys_status_check_ac80797e','task_actions_actor_id_users_id_fk','task_extension_requests_requested_by_users_id_fk','task_extension_requests_status_check_2e71eee3','tasks_assigned_by_users_id_fk','tasks_assigned_to_users_id_fk','tasks_status_check_e033bbf5','wordsearch_attempts_status_check_67666f95','wordsearch_puzzles_status_check_ac80797e') AND NOT convalidated;
SELECT '8a uq_monthly_schedule_org_wide' AS check, CASE WHEN EXISTS (SELECT 1 FROM pg_indexes WHERE indexname = 'uq_monthly_schedule_org_wide') THEN 'ТИЙМ' ELSE 'ҮГҮЙ' END AS result;

\echo '== Апп аль хэрэглэгчээр холбогдож байна (taskflow_app байх ёстой)'
SELECT 'conn ' || usename AS check, count(*)::text AS result FROM pg_stat_activity WHERE datname = current_database() AND usename IS NOT NULL GROUP BY usename ORDER BY usename;
SELECT 'taskflow_app NOBYPASSRLS' AS check, COALESCE((SELECT CASE WHEN rolbypassrls THEN 'BYPASSRLS (буруу)' ELSE 'ТИЙМ' END FROM pg_roles WHERE rolname = 'taskflow_app'), 'ҮГҮЙ') AS result;

\echo '== 8b.4 uploads хүснэгт'
SELECT '8b uploads хүснэгт' AS check, CASE WHEN to_regclass('public.uploads') IS NULL THEN 'ҮГҮЙ' ELSE 'ТИЙМ' END AS result;
SELECT '8b uploads RLS/FORCE' AS check, COALESCE((SELECT relrowsecurity || '/' || relforcerowsecurity FROM pg_class WHERE oid = to_regclass('public.uploads')), '-') AS result;
SELECT '8b uploads policy USING (app.org_id)' AS check,
       COALESCE((SELECT CASE WHEN qual LIKE '%app.org_id%' AND with_check LIKE '%app.org_id%' THEN 'ТИЙМ' ELSE 'НЭЭЛТТЭЙ (буруу)' END FROM pg_policies WHERE tablename = 'uploads' LIMIT 1), '-') AS result;
SELECT '8b uploads мөр' AS check, CASE WHEN to_regclass('public.uploads') IS NULL THEN '-' ELSE (xpath('/row/c/text()', query_to_xml('select count(*) as c from uploads', false, true, '')))[1]::text END AS result;

\echo '== 8b.2 ХН-ийн 16 хүснэгт (RLS / FORCE / policy USING)'
SELECT '8b ' || c.relname AS check,
       c.relrowsecurity || '/' || c.relforcerowsecurity || '/' ||
       COALESCE((SELECT CASE WHEN p.qual LIKE '%app.org_id%' THEN 'policy' ELSE 'policy-НЭЭЛТТЭЙ' END FROM pg_policies p WHERE p.tablename = c.relname LIMIT 1), 'no-policy') AS result
FROM pg_class c
WHERE c.relkind = 'r' AND c.relnamespace = 'public'::regnamespace AND c.relname IN (
  'employee_profiles','employee_education','employee_trainings','employee_competencies','employee_languages',
  'employment_history','employee_appointments','employee_leaves','employee_family','employee_military',
  'employee_awards','employee_legal_records','employee_works','employee_children','employee_change_requests',
  'employee_disability_records')
ORDER BY c.relname;

\echo '== 8b.3 auth баганын эрх (W-ийн дараа: password/token f, INSERT/DELETE t)'
SELECT '8b accounts.password SELECT' AS check, has_column_privilege('taskflow_app', 'accounts', 'password', 'SELECT')::text AS result;
SELECT '8b sessions.token SELECT' AS check, has_column_privilege('taskflow_app', 'sessions', 'token', 'SELECT')::text AS result;
SELECT '8b verifications SELECT' AS check, has_table_privilege('taskflow_app', 'verifications', 'SELECT')::text AS result;
SELECT '8b accounts INSERT' AS check, has_table_privilege('taskflow_app', 'accounts', 'INSERT')::text AS result;
SELECT '8b accounts.password UPDATE' AS check, has_column_privilege('taskflow_app', 'accounts', 'password', 'UPDATE')::text AS result;
SELECT '8b sessions DELETE' AS check, has_table_privilege('taskflow_app', 'sessions', 'DELETE')::text AS result;

COMMIT;
