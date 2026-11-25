-- Phase 8.1 (DB-001/DB-002) — indexes. Run OUTSIDE a transaction (CONCURRENTLY), before db:push.
-- psql -v ON_ERROR_STOP=1 -f phase8-indexes.sql   (re-runnable: IF NOT EXISTS)
-- Rollback: DROP INDEX CONCURRENTLY IF EXISTS <name>; for each line below.
-- DESC columns are written "DESC NULLS LAST" to match what drizzle-kit generates (otherwise db:push drops/recreates them).

CREATE INDEX CONCURRENTLY IF NOT EXISTS notifications_user_created_idx ON notifications USING btree (user_id, created_at DESC NULLS LAST);
CREATE INDEX CONCURRENTLY IF NOT EXISTS notifications_user_unread_idx ON notifications USING btree (user_id) WHERE is_read = false;
CREATE INDEX CONCURRENTLY IF NOT EXISTS tasks_assignee_status_idx ON tasks USING btree (assigned_to, status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS tasks_assigned_by_idx ON tasks USING btree (assigned_by);
CREATE INDEX CONCURRENTLY IF NOT EXISTS tasks_org_unit_idx ON tasks USING btree (organization_id, org_unit_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS user_org_units_user_idx ON user_org_units USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS user_org_units_unit_idx ON user_org_units USING btree (org_unit_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS sessions_user_idx ON sessions USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS accounts_user_idx ON accounts USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS users_org_idx ON users USING btree (organization_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS employee_profiles_org_idx ON employee_profiles USING btree (organization_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS letter_recipients_user_idx ON letter_recipients USING btree (user_id, organization_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS letters_sender_sent_idx ON letters USING btree (sender_id, sent_at DESC NULLS LAST);
CREATE INDEX CONCURRENTLY IF NOT EXISTS employee_change_requests_org_status_idx ON employee_change_requests USING btree (organization_id, status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS annual_leave_requests_org_status_idx ON annual_leave_requests USING btree (organization_id, status);
CREATE INDEX CONCURRENTLY IF NOT EXISTS annual_leave_requests_employee_idx ON annual_leave_requests USING btree (employee_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS audit_logs_actor_idx ON audit_logs USING btree (actor_user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS announcement_reads_user_idx ON announcement_reads USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS employee_appointments_employee_idx ON employee_appointments USING btree (employee_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS employment_history_employee_idx ON employment_history USING btree (employee_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS quiz_attempts_user_idx ON quiz_attempts USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS quiz_targets_user_idx ON quiz_targets USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS live_participants_user_idx ON live_participants USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS crossword_attempts_user_idx ON crossword_attempts USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS crossword_targets_user_idx ON crossword_targets USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS crossword_participants_user_idx ON crossword_participants USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS wordsearch_attempts_user_idx ON wordsearch_attempts USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS wordsearch_targets_user_idx ON wordsearch_targets USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS wordsearch_participants_user_idx ON wordsearch_participants USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS survey_responses_user_idx ON survey_responses USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS kpi_values_user_idx ON kpi_values USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS feed_reactions_user_idx ON feed_reactions USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS feed_poll_votes_user_idx ON feed_poll_votes USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS kudos_recipients_user_idx ON kudos_recipients USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS announcement_targets_user_idx ON announcement_targets USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS announcement_reactions_user_idx ON announcement_reactions USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS message_reactions_user_idx ON message_reactions USING btree (user_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS schedule_entries_employee_idx ON schedule_entries USING btree (employee_id);
CREATE INDEX CONCURRENTLY IF NOT EXISTS performance_evaluations_employee_idx ON performance_evaluations USING btree (employee_id);
