-- RM-07 / D-52 batch 3a: RLS on 20 tables — chat (conversations + members, message attachments/reactions),
-- letter children, service requests, daily briefing (org_vision, safety_briefings, acknowledgments),
-- org_values, leave overlap rules / conflict pairs, announcement children, task_actions, user_org_units.
-- 14 tables carry organization_id (org_isolation as in batches 1–2). 6 child tables have no
-- organization_id: their policy follows the parent row (the parent is under RLS, so the EXISTS
-- sub-select only finds the caller's org). user_org_units also checks the user's org on writes.
-- No code change is needed (all access already goes through the routed db / withOrg inside requests);
-- runs on the current image. Policies are also declared in src/db/schema (orgIsolation()/viaParent())
-- so drizzle-kit push keeps them; FORCE is set only here. Idempotent. Rollback: rm07-batch3a-rls-rollback.sql.
BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'conversations','message_attachments','message_reactions',
    'letter_recipients','letter_attachments','letter_replies',
    'service_requests','service_request_attachments',
    'org_vision','safety_briefings','briefing_acknowledgments','org_values',
    'leave_overlap_rules','leave_conflict_pairs'
  ] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON %I
      USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
      WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$p$, t);
  END LOOP;
END $$;

-- child tables: visible when the parent row is visible
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('conversation_members',   'conversations', 'conversation_id'),
    ('announcement_targets',   'announcements', 'announcement_id'),
    ('announcement_reads',     'announcements', 'announcement_id'),
    ('announcement_reactions', 'announcements', 'announcement_id'),
    ('task_actions',           'tasks',         'task_id')
  ) AS v(child, parent, fk) LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', r.child);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', r.child);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', r.child);
    EXECUTE format($p$CREATE POLICY org_isolation ON %1$I
      USING (EXISTS (SELECT 1 FROM %2$I p WHERE p.id = %1$I.%3$I))
      WITH CHECK (EXISTS (SELECT 1 FROM %2$I p WHERE p.id = %1$I.%3$I))$p$, r.child, r.parent, r.fk);
  END LOOP;
END $$;

-- user_org_units: visible with its org unit; writes also require the user to be in the caller's org
-- (users is not under RLS until batch 3b, so its org is compared explicitly — as user_roles does).
ALTER TABLE user_org_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_org_units FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation ON user_org_units;
CREATE POLICY org_isolation ON user_org_units
  USING (EXISTS (SELECT 1 FROM org_units p WHERE p.id = user_org_units.org_unit_id))
  WITH CHECK (EXISTS (SELECT 1 FROM org_units p WHERE p.id = user_org_units.org_unit_id)
    AND EXISTS (SELECT 1 FROM users u WHERE u.id = user_org_units.user_id
                AND u.organization_id = nullif(current_setting('app.org_id', true), '')::uuid));

COMMIT;
