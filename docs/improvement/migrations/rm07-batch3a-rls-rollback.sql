-- RM-07 / D-52 batch 3a — ROLLBACK of rm07-batch3a-rls.sql (seconds, no image change, no data change).
-- Afterwards the 20 tables behave as before batch 3a (app-level filtering only). Batches 1–2 are not touched.
-- Re-apply later with rm07-batch3a-rls.sql (idempotent).
--
-- NOTE: drizzle-kit push (dev/CI) re-creates the policies declared in src/db/schema and may enable
-- RLS again on a dev DB (without FORCE); production does not run push.
BEGIN;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'conversations','message_attachments','message_reactions',
    'letter_recipients','letter_attachments','letter_replies',
    'service_requests','service_request_attachments',
    'org_vision','safety_briefings','briefing_acknowledgments','org_values',
    'leave_overlap_rules','leave_conflict_pairs',
    'conversation_members','announcement_targets','announcement_reads','announcement_reactions',
    'task_actions','user_org_units'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format('ALTER TABLE %I NO FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I DISABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;

COMMIT;
