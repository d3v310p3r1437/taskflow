-- RM-21 — index for headcount per position (user_org_units.position_id). Run OUTSIDE a transaction (CONCURRENTLY).
-- Order: any time — before or after the image (no code depends on it).
-- psql -v ON_ERROR_STOP=1 -f rm21-position-index.sql   (re-runnable: IF NOT EXISTS)
-- If an earlier CONCURRENTLY run was interrupted the index is left INVALID and IF NOT EXISTS skips it:
--   check `d user_org_units` — INVALID → DROP INDEX CONCURRENTLY user_org_units_position_idx; then re-run.
-- Rollback: DROP INDEX CONCURRENTLY IF EXISTS user_org_units_position_idx;
-- Matches src/db/schema/users.ts (a later db:push reports "No changes").

CREATE INDEX CONCURRENTLY IF NOT EXISTS user_org_units_position_idx ON user_org_units USING btree (position_id);
