-- RM-01a — planning module: plans, plan_items, plan_item_collaborators, fulfillments (+ RLS).
-- Order: run BEFORE the RM-01a image, then scripts/backfill-permissions.ts (plan:manage → org-admin).
-- psql -v ON_ERROR_STOP=1 -f rm01a-plans.sql
-- Matches src/db/schema/plans.ts (a later db:push reports "No changes"). Idempotent.
-- Pre-check: the stale migrations in src/db/migrations once created other `plans` / `plan_items` /
-- `fulfillments` tables. The DO block below stops if such an OLD table is found (it has no
-- organization_id column on plan_items) instead of silently mixing two shapes.
-- Rollback (only together with the pre-RM-01a image):
--   BEGIN; DROP TABLE IF EXISTS fulfillments, plan_item_collaborators, plan_items, plans; COMMIT;
BEGIN;

DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_schema = 'public' AND table_name = 'plan_items')
     AND NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'plan_items' AND column_name = 'organization_id') THEN
    RAISE EXCEPTION 'rm01a: an old plan_items table exists (no organization_id) — stop and check it first';
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS plans (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  org_unit_id     uuid,
  title           varchar(255) NOT NULL,
  description     text,
  period_type     varchar(10) NOT NULL,
  period_year     integer NOT NULL,
  period_quarter  integer,
  period_month    integer,
  start_date      date NOT NULL,
  end_date        date NOT NULL,
  status          varchar(10) NOT NULL DEFAULT 'draft',
  uses_weighting  boolean NOT NULL DEFAULT false,
  created_by      uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plans_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT plans_org_unit_id_org_units_id_fk FOREIGN KEY (org_unit_id) REFERENCES org_units(id) ON DELETE RESTRICT,
  CONSTRAINT plans_created_by_users_id_fk FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT plans_dates CHECK (end_date >= start_date),
  CONSTRAINT plans_status_check_528c21be CHECK (status IN ('draft', 'active', 'closed')),
  CONSTRAINT plans_period_type_check_4316af89 CHECK (period_type IN ('yearly', 'quarterly', 'monthly'))
);
CREATE INDEX IF NOT EXISTS plans_org_status_idx ON plans (organization_id, status);
CREATE INDEX IF NOT EXISTS plans_unit_idx ON plans (org_unit_id);

CREATE TABLE IF NOT EXISTS plan_items (
  id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    uuid NOT NULL,
  plan_id            uuid NOT NULL,
  parent_id          uuid,
  title              varchar(500) NOT NULL,
  description        text,
  baseline           text,
  target_description text,
  target_value       numeric(14, 2),
  unit_of_measure    varchar(50),
  weight             numeric(5, 2) NOT NULL DEFAULT '0',
  order_index        integer NOT NULL DEFAULT 0,
  status             varchar(15) NOT NULL DEFAULT 'not_started',
  owner_id           uuid,
  due_date           date,
  created_at         timestamptz NOT NULL DEFAULT now(),
  updated_at         timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_items_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT plan_items_plan_id_plans_id_fk FOREIGN KEY (plan_id) REFERENCES plans(id) ON DELETE CASCADE,
  CONSTRAINT plan_items_parent_id_fk FOREIGN KEY (parent_id) REFERENCES plan_items(id) ON DELETE CASCADE,
  CONSTRAINT plan_items_owner_id_users_id_fk FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT plan_items_weight_range CHECK (weight >= 0 AND weight <= 100),
  CONSTRAINT plan_items_target_positive CHECK (target_value IS NULL OR target_value > 0),
  CONSTRAINT plan_items_status_check_90b1b649 CHECK (status IN ('not_started', 'in_progress', 'done'))
);
CREATE INDEX IF NOT EXISTS plan_items_plan_idx ON plan_items (plan_id);
CREATE INDEX IF NOT EXISTS plan_items_owner_idx ON plan_items (owner_id);
CREATE INDEX IF NOT EXISTS plan_items_parent_idx ON plan_items (parent_id);

CREATE TABLE IF NOT EXISTS plan_item_collaborators (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  plan_item_id    uuid NOT NULL,
  user_id         uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT plan_item_collaborators_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT plan_item_collaborators_plan_item_id_plan_items_id_fk FOREIGN KEY (plan_item_id) REFERENCES plan_items(id) ON DELETE CASCADE,
  CONSTRAINT plan_item_collaborators_user_id_users_id_fk FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT plan_item_collaborators_item_user UNIQUE (plan_item_id, user_id)
);
CREATE INDEX IF NOT EXISTS plan_item_collaborators_user_idx ON plan_item_collaborators (user_id);

CREATE TABLE IF NOT EXISTS fulfillments (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  plan_item_id    uuid NOT NULL,
  actual_value    numeric(14, 2),
  percentage      numeric(5, 2) NOT NULL,
  note            text,
  status          varchar(10) NOT NULL DEFAULT 'draft',
  reported_by     uuid NOT NULL,
  reported_at     timestamptz,
  reviewed_by     uuid,
  reviewed_at     timestamptz,
  review_note     text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fulfillments_organization_id_organizations_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT fulfillments_plan_item_id_plan_items_id_fk FOREIGN KEY (plan_item_id) REFERENCES plan_items(id) ON DELETE CASCADE,
  CONSTRAINT fulfillments_reported_by_users_id_fk FOREIGN KEY (reported_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fulfillments_reviewed_by_users_id_fk FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE RESTRICT,
  CONSTRAINT fulfillments_percentage_range CHECK (percentage >= 0 AND percentage <= 200),
  CONSTRAINT fulfillments_status_check_60ad7bd2 CHECK (status IN ('draft', 'submitted', 'approved', 'rejected'))
);
CREATE INDEX IF NOT EXISTS fulfillments_item_status_idx ON fulfillments (plan_item_id, status);
CREATE INDEX IF NOT EXISTS fulfillments_org_status_idx ON fulfillments (organization_id, status);
CREATE UNIQUE INDEX IF NOT EXISTS fulfillments_one_open_per_item ON fulfillments (plan_item_id)
  WHERE status IN ('draft', 'submitted');

-- RLS (stage 3 pattern): FORCE + org_isolation + app role grants
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['plans', 'plan_items', 'plan_item_collaborators', 'fulfillments'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('DROP POLICY IF EXISTS org_isolation ON %I', t);
    EXECUTE format($p$CREATE POLICY org_isolation ON %I
      USING (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)
      WITH CHECK (organization_id = nullif(current_setting('app.org_id', true), '')::uuid)$p$, t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO taskflow_app', t);
  END LOOP;
END $$;

COMMIT;
