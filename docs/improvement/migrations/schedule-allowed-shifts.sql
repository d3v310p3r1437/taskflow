-- U-18 (2026-12-02): shift types a position may work, besides its default (position_shift_types).
-- Additive only — no existing row changes. Run before deploying the image (or let db:push create it).
-- psql -v ON_ERROR_STOP=1 -f schedule-allowed-shifts.sql   (re-runnable: IF NOT EXISTS)
-- Rollback: DROP TABLE IF EXISTS position_allowed_shift_types;
-- Same isolation model as the other schedule tables: app-level organization_id filtering (no RLS yet).

CREATE TABLE IF NOT EXISTS position_allowed_shift_types (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id uuid NOT NULL,
  position_id     uuid NOT NULL,
  shift_type_id   uuid NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT past_organization_id_fk FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
  CONSTRAINT past_position_id_fk     FOREIGN KEY (position_id)     REFERENCES positions(id)     ON DELETE CASCADE,
  CONSTRAINT past_shift_type_id_fk   FOREIGN KEY (shift_type_id)   REFERENCES shift_types(id)   ON DELETE CASCADE,
  CONSTRAINT uq_position_allowed_shift_type UNIQUE (position_id, shift_type_id)
);
CREATE INDEX IF NOT EXISTS position_allowed_shift_types_org_idx ON position_allowed_shift_types USING btree (organization_id);
