-- READ-ONLY: production DB дээр сайжруулалтын 3/4-р үе шатны алхмууд хийгдсэн эсэхийг шалгана.
-- Зөвхөн SELECT — юу ч өөрчлөхгүй (транзакц READ ONLY).
--   docker exec -i taskflow-db psql -U taskflow -d taskflow -X -A -F ' | ' < scripts/prod-status-check.sql
-- Гаралтыг бүтнээр нь Claude-д өгнө (нууц үг, имэйл гарахгүй — зөвхөн тоо, тийм/үгүй).
\pset footer off
BEGIN TRANSACTION READ ONLY;

\echo '== C4 phase3-rbac.sql'
SELECT 'C4a user_roles.org_unit_id багана хасагдсан' AS check,
       CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='user_roles' AND column_name='org_unit_id') THEN 'ҮГҮЙ (багана байна)' ELSE 'ТИЙМ' END AS result;
SELECT 'C4b UNIQUE role_permissions_role_perm_uq' AS check,
       CASE WHEN EXISTS (SELECT 1 FROM pg_constraint WHERE conname='role_permissions_role_perm_uq') THEN 'ТИЙМ' ELSE 'ҮГҮЙ' END AS result;
SELECT 'C4c UNIQUE user_roles_user_role_uq' AS check,
       CASE WHEN EXISTS (SELECT 1 FROM pg_constraint WHERE conname='user_roles_user_role_uq') THEN 'ТИЙМ' ELSE 'ҮГҮЙ' END AS result;

\echo '== C5 taskflow_app role'
SELECT 'C5 taskflow_app (NOBYPASSRLS)' AS check,
       COALESCE((SELECT CASE WHEN rolbypassrls THEN 'БАЙНА, гэхдээ BYPASSRLS (буруу)' ELSE 'ТИЙМ' END FROM pg_roles WHERE rolname='taskflow_app'), 'ҮГҮЙ') AS result;

\echo '== C6 phase3-rls.sql (ENABLE + FORCE + policy)'
SELECT 'C6 ' || c.relname AS check,
       CASE WHEN c.relrowsecurity AND c.relforcerowsecurity
             AND EXISTS (SELECT 1 FROM pg_policies p WHERE p.tablename = c.relname) THEN 'ТИЙМ'
            ELSE 'ҮГҮЙ (rls=' || c.relrowsecurity || ', force=' || c.relforcerowsecurity
                 || ', policy=' || (SELECT count(*) FROM pg_policies p WHERE p.tablename = c.relname) || ')' END AS result
FROM pg_class c
WHERE c.relkind = 'r' AND c.relname IN ('notifications','audit_logs','chat_messages','letters','annual_leave_requests','roles','user_roles')
ORDER BY c.relname;

\echo '== C7 апп аль хэрэглэгчээр холбогдож байна (taskflow_app байх ёстой)'
SELECT 'C7 ' || usename AS check, count(*)::text AS result FROM pg_stat_activity WHERE datname = current_database() GROUP BY usename ORDER BY usename;

\echo '== D3 4-р үе шатны schema'
SELECT 'D3 ' || x.tbl || '.' || x.col AS check,
       CASE WHEN EXISTS (SELECT 1 FROM information_schema.columns c WHERE c.table_name = x.tbl AND c.column_name = x.col) THEN 'ТИЙМ' ELSE 'ҮГҮЙ' END AS result
FROM (VALUES
  ('phase4-auth', 'users', 'failed_login_count'),
  ('phase4-auth', 'users', 'locked_until'),
  ('phase4-leave-schedule', 'organizations', 'leave_min_gap_months'),
  ('phase4-leave-schedule', 'monthly_schedules', 'status'),
  ('phase4-leave-schedule', 'schedule_entries', 'snap_work_hours'),
  ('phase4-meetings', 'meetings', 'deleted_at'),
  ('phase4-meetings', 'meeting_assignments', 'deleted_at'),
  ('phase4-evaluation', 'performance_evaluations', 'reference_snapshot'),
  ('phase4-quiz', 'quiz_attempt_questions', 'points_possible'),
  ('phase4-quiz', 'quizzes', 'audience_selection'),
  ('phase4-communication', 'announcement_targets', 'include_subunits')
) AS x(file, tbl, col)
ORDER BY x.file;

\echo '== D3 4-р үе шатны өгөгдлийн алхмууд (үлдэгдэл 0 = хийгдсэн эсвэл хийх зүйлгүй)'
SELECT 'D3 phase4-auth: том үсэг/зайтай имэйл үлдсэн' AS check,
       (SELECT count(*) FROM users WHERE email <> lower(trim(email)))::text AS result;
SELECT 'D3 phase4-hr (HR-009 case A): үндсэн нэгжгүй hunii_oron_tur үлдсэн' AS check,
       (SELECT count(DISTINCT ep.user_id) FROM employee_appointments ea JOIN employee_profiles ep ON ep.id = ea.employee_id
         WHERE ea.is_current AND ea.appointment_subtype = 'hunii_oron_tur' AND ea.org_unit_id IS NOT NULL AND ep.user_id IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM user_org_units u WHERE u.user_id = ep.user_id AND u.is_primary)
           AND NOT EXISTS (SELECT 1 FROM employee_appointments ea2 WHERE ea2.employee_id = ea.employee_id AND ea2.is_current AND ea2.id <> ea.id
                           AND (ea2.appointment_subtype IS NULL OR ea2.appointment_subtype IN ('undsen','geree','turshilt'))))::text AS result;
SELECT 'D3 phase4-leave-schedule: 07-10 Наадамтай байгууллага / нийт' AS check,
       (SELECT count(DISTINCT organization_id) FROM public_holidays WHERE to_char(holiday_date, 'MM-DD') = '07-10')::text
       || ' / ' || (SELECT count(*) FROM organizations)::text AS result;
SELECT 'D3 phase4-leave-schedule: «Их дэлхийн гэгээрэл» нэр үлдсэн' AS check,
       (SELECT count(*) FROM public_holidays WHERE name = 'Их дэлхийн гэгээрэл')::text AS result;

\echo '== D4 эрхийн sync (каталогийн шинэ түлхүүрүүд)'
SELECT 'D4 ' || k.key AS check,
       CASE WHEN EXISTS (SELECT 1 FROM permissions p WHERE p.key = k.key) THEN 'ТИЙМ' ELSE 'ҮГҮЙ' END AS result
FROM (VALUES ('files:admin'), ('compliance:exempt'), ('okr:read'), ('request:manage'),
             ('schedule:manage:unit'), ('announcement:manage:unit')) AS k(key);

\echo '== Ерөнхий'
SELECT 'Байгууллага' AS check, count(*)::text AS result FROM organizations;
SELECT 'Идэвхтэй хэрэглэгч' AS check, count(*)::text AS result FROM users WHERE is_active;

ROLLBACK;
