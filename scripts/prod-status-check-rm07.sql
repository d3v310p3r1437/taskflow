-- RM-07 / D-52 batch 1 — production status check (READ-ONLY: runs inside BEGIN … ROLLBACK).
-- Run as the owner (superuser) — it switches to taskflow_app with SET LOCAL ROLE to see what the app sees:
--   docker exec -i taskflow-db psql -U taskflow -d taskflow -X -v ON_ERROR_STOP=1 < scripts/prod-status-check-rm07.sql
-- Before the SQL (P0): rls/force = f, policy = -, null_org = 0, privileges all t. Sections 3/4 are not
--   meaningful yet (no RLS: the app role sees every org's rows, so mismatches > 0 with 2+ orgs is normal).
-- After the SQL (W):   rls/force = t, policy = org_isolation, mismatches = 0, section 4 all 0.
BEGIN;
SET LOCAL lock_timeout = '3s';

CREATE TEMP TABLE rm07_tables(t text PRIMARY KEY) ON COMMIT DROP;
INSERT INTO rm07_tables VALUES
  ('unit_types'),('org_units'),('positions'),('tasks'),('task_extension_requests'),
  ('meetings'),('meeting_assignments'),('meeting_assignment_targets'),
  ('shift_types'),('position_shift_types'),('position_allowed_shift_types'),('employee_shift_settings'),
  ('monthly_schedules'),('schedule_entries'),('announcements'),('public_holidays');

\echo '== 1. RLS state (relrowsecurity / relforcerowsecurity / policy) + rows without an organization'
CREATE TEMP TABLE rm07_state(t text, rls bool, force bool, policy text, null_org bigint, owner_total bigint) ON COMMIT DROP;
DO $$
DECLARE r record; n bigint; tot bigint;
BEGIN
  FOR r IN SELECT t FROM rm07_tables ORDER BY t LOOP
    EXECUTE format('SELECT count(*) FILTER (WHERE organization_id IS NULL), count(*) FROM %I', r.t) INTO n, tot;
    INSERT INTO rm07_state
      SELECT r.t, c.relrowsecurity, c.relforcerowsecurity,
             coalesce((SELECT string_agg(p.policyname, ',') FROM pg_policies p WHERE p.tablename = r.t AND p.schemaname = 'public'), '-'),
             n, tot
      FROM pg_class c WHERE c.oid = format('public.%I', r.t)::regclass;
  END LOOP;
END $$;
SELECT * FROM rm07_state ORDER BY t;

\echo '== 2. App role (taskflow_app) table privileges — all four must be true'
SELECT t,
       has_table_privilege('taskflow_app', format('public.%I', t), 'SELECT') AS sel,
       has_table_privilege('taskflow_app', format('public.%I', t), 'INSERT') AS ins,
       has_table_privilege('taskflow_app', format('public.%I', t), 'UPDATE') AS upd,
       has_table_privilege('taskflow_app', format('public.%I', t), 'DELETE') AS del
FROM rm07_tables ORDER BY t;

\echo '== 3. Parity: rows the app role sees per organization (app.org_id) vs the owner — mismatches must be 0'
CREATE TEMP TABLE rm07_parity(org uuid, t text, owner_n bigint, app_n bigint) ON COMMIT DROP;
CREATE TEMP TABLE rm07_noorg(t text, app_n bigint) ON COMMIT DROP;
DO $$
DECLARE o record; r record; own bigint; app bigint;
BEGIN
  FOR r IN SELECT t FROM rm07_tables LOOP
    -- no organization context: the app role must see nothing once RLS is on
    PERFORM set_config('app.org_id', '', true);
    EXECUTE 'SET LOCAL ROLE taskflow_app';
    EXECUTE format('SELECT count(*) FROM %I', r.t) INTO app;
    EXECUTE 'RESET ROLE';
    INSERT INTO rm07_noorg VALUES (r.t, app);
    FOR o IN SELECT id FROM organizations LOOP
      EXECUTE format('SELECT count(*) FROM %I WHERE organization_id = $1', r.t) INTO own USING o.id;
      PERFORM set_config('app.org_id', o.id::text, true);
      EXECUTE 'SET LOCAL ROLE taskflow_app';
      EXECUTE format('SELECT count(*) FROM %I', r.t) INTO app;
      EXECUTE 'RESET ROLE';
      INSERT INTO rm07_parity VALUES (o.id, r.t, own, app);
    END LOOP;
  END LOOP;
  PERFORM set_config('app.org_id', '', true);
END $$;
SELECT count(*) FILTER (WHERE owner_n <> app_n) AS mismatches,
       count(DISTINCT org) AS orgs, sum(owner_n) AS owner_rows, sum(app_n) AS app_rows
FROM rm07_parity;
SELECT p.t, o.name, p.owner_n, p.app_n FROM rm07_parity p JOIN organizations o ON o.id = p.org
WHERE p.owner_n <> p.app_n ORDER BY 1, 2;

\echo '== 4. App role WITHOUT app.org_id (after the SQL: every row 0)'
SELECT * FROM rm07_noorg ORDER BY t;

\echo '== 5. Connections'
SELECT usename, state, count(*) FROM pg_stat_activity WHERE datname = current_database() GROUP BY 1, 2 ORDER BY 1, 2;

ROLLBACK;
