-- RM-07 / D-52 batch 3b — ROLLBACK of rm07-batch3b-rls.sql (seconds, no image change, no data change).
-- Afterwards users, organizations, sessions, accounts and role_permissions behave as before batch 3b
-- (app-level filtering + the 8b column grants), and the four batch-3a child tables get back their
-- batch-3a policy (no user-org write check). Batches 1, 2 and the rest of 3a are not touched.
-- The batch-3b image may stay: it works with and without these policies.
-- Re-apply later with rm07-batch3b-rls.sql (idempotent).
--
-- NOTE: drizzle-kit push (dev/CI) re-creates the policies declared in src/db/schema and may enable
-- RLS again on a dev DB (without FORCE); production does not run push.
BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['users','organizations','sessions','accounts','role_permissions'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation_read ON %I', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation_write ON %I', t);
    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

-- batch-3a policy for the four child tables (parent row only)
DO $$
DECLARE r record;
BEGIN
  FOR r IN SELECT * FROM (VALUES
    ('conversation_members',   'conversations', 'conversation_id'),
    ('announcement_targets',   'announcements', 'announcement_id'),
    ('announcement_reads',     'announcements', 'announcement_id'),
    ('announcement_reactions', 'announcements', 'announcement_id')
  ) AS v(child, parent, fk) LOOP
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', r.child);
    EXECUTE format($p$CREATE POLICY org_isolation ON %1$I
      USING (EXISTS (SELECT 1 FROM %2$I p WHERE p.id = %1$I.%3$I))
      WITH CHECK (EXISTS (SELECT 1 FROM %2$I p WHERE p.id = %1$I.%3$I))$p$, r.child, r.parent, r.fk);
  END LOOP;
END $$;

COMMIT;
