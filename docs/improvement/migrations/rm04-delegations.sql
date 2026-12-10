-- RM-04 / Q-36 — dated substitutes (user_delegations) + task_actions.on_behalf_of + annual_leave_requests.substitute_user_id.
-- Order: run BEFORE the RM-04 image (the old image ignores the new table/column). Idempotent.
-- psql -v ON_ERROR_STOP=1 -f rm04-delegations.sql
-- Matches src/db/schema/delegations.ts + tasks.ts (a later db:push reports "No changes").
-- Rollback (only together with the pre-RM-04 image):
--   BEGIN; DROP TABLE IF EXISTS user_delegations; ALTER TABLE task_actions DROP COLUMN IF EXISTS on_behalf_of; ALTER TABLE annual_leave_requests DROP COLUMN IF EXISTS substitute_user_id; COMMIT;
BEGIN;

CREATE TABLE IF NOT EXISTS user_delegations (
  id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  uuid NOT NULL,
  delegator_id     uuid NOT NULL,
  delegate_id      uuid NOT NULL,
  starts_on        date NOT NULL,
  ends_on          date NOT NULL,
  source           varchar(10) NOT NULL DEFAULT 'manual',
  leave_request_id uuid,
  note             text,
  created_by       uuid NOT NULL,
  created_at       timestamptz NOT NULL DEFAULT now(),
  revoked_at       timestamptz,
  revoked_by       uuid,
  -- FK names match drizzle (<table>_<col>_<ref>_id_fk) so a later db:push reports no changes
  CONSTRAINT user_delegations_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT user_delegations_delegator_id_users_id_fk FOREIGN KEY (delegator_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT user_delegations_delegate_id_users_id_fk FOREIGN KEY (delegate_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT user_delegations_leave_request_id_annual_leave_requests_id_fk FOREIGN KEY (leave_request_id) REFERENCES annual_leave_requests(id) ON DELETE SET NULL,
  CONSTRAINT user_delegations_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT user_delegations_revoked_by_users_id_fk FOREIGN KEY (revoked_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT user_delegations_not_self CHECK (delegator_id <> delegate_id),
  CONSTRAINT user_delegations_dates CHECK (ends_on >= starts_on),
  CONSTRAINT user_delegations_source_check_39144338 CHECK (source IN ('manual', 'leave'))
);
CREATE INDEX IF NOT EXISTS user_delegations_delegate_idx  ON user_delegations (delegate_id, starts_on);
CREATE INDEX IF NOT EXISTS user_delegations_delegator_idx ON user_delegations (delegator_id, starts_on);
CREATE INDEX IF NOT EXISTS user_delegations_leave_idx     ON user_delegations (leave_request_id);

ALTER TABLE task_actions ADD COLUMN IF NOT EXISTS on_behalf_of uuid;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'task_actions_on_behalf_of_users_id_fk') THEN
    ALTER TABLE task_actions ADD CONSTRAINT task_actions_on_behalf_of_users_id_fk
      FOREIGN KEY (on_behalf_of) REFERENCES users(id) ON DELETE RESTRICT;
  END IF;
END $$;

ALTER TABLE annual_leave_requests ADD COLUMN IF NOT EXISTS substitute_user_id uuid;
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'annual_leave_requests_substitute_user_id_users_id_fk') THEN
    ALTER TABLE annual_leave_requests ADD CONSTRAINT annual_leave_requests_substitute_user_id_users_id_fk
      FOREIGN KEY (substitute_user_id) REFERENCES users(id) ON DELETE SET NULL;
  END IF;
END $$;

ALTER TABLE user_delegations ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_delegations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS org_isolation ON user_delegations;
CREATE POLICY org_isolation ON user_delegations
  USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
  WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid);
GRANT SELECT, INSERT, UPDATE, DELETE ON user_delegations TO taskflow_app;

COMMIT;
