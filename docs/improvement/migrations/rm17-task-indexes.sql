-- RM-17 (D-40) — indexes for the server-paged /tasks lists. Run OUTSIDE a transaction (CONCURRENTLY).
-- Order: may run before or after the RM-17 image (the old image works with either index set).
-- psql -v ON_ERROR_STOP=1 -f rm17-task-indexes.sql   (re-runnable: IF [NOT] EXISTS)
-- Rollback:
--   CREATE INDEX CONCURRENTLY IF NOT EXISTS tasks_assigned_by_idx ON tasks USING btree (assigned_by);
--   DROP INDEX CONCURRENTLY IF EXISTS tasks_assigned_by_created_idx;
--   DROP INDEX CONCURRENTLY IF EXISTS tasks_org_status_due_idx;
-- Matches src/db/schema/tasks.ts (a later db:push reports "No changes").

CREATE INDEX CONCURRENTLY IF NOT EXISTS tasks_assigned_by_created_idx ON tasks USING btree (assigned_by, created_at);
CREATE INDEX CONCURRENTLY IF NOT EXISTS tasks_org_status_due_idx ON tasks USING btree (organization_id, status, due_date);
-- Superseded by tasks_assigned_by_created_idx (same leading column)
DROP INDEX CONCURRENTLY IF EXISTS tasks_assigned_by_idx;
