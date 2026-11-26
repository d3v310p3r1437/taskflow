-- Phase 8b.3 (D-45): the app role (taskflow_app) can no longer READ password hashes, OAuth tokens,
-- session tokens or verification values. Better-Auth runs on the owner connection (dbSystem).
-- Column grants (not RLS — these tables have no org semantics) keep the app's atomic flows working:
--   accounts:  insert a credential with a new user, update the password hash (admin reset / change),
--              look rows up by user_id/provider_id — never select password / tokens.
--   sessions:  delete a user's sessions (deactivation, role change, password change) by user_id/id —
--              never select the token.
--   verifications: no access.
-- Prerequisite: phase3-rls.sql (taskflow_app). Deploy: the 8b image FIRST, then this SQL. Idempotent.
-- drizzle-kit push does not manage grants (a second push stays "No changes").
BEGIN;

REVOKE ALL ON TABLE accounts, sessions, verifications FROM taskflow_app;

GRANT SELECT (id, user_id, account_id, provider_id, created_at, updated_at),
      INSERT,
      UPDATE (password, updated_at)
  ON TABLE accounts TO taskflow_app;

GRANT SELECT (id, user_id, organization_id, expires_at, created_at, updated_at),
      DELETE
  ON TABLE sessions TO taskflow_app;

COMMIT;

-- Rollback:
-- GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE accounts, sessions, verifications TO taskflow_app;
