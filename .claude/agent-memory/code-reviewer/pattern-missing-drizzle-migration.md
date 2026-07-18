---
name: pattern-missing-drizzle-migration
description: New schema tables added in src/db/schema without a corresponding generated migration in src/db/migrations
metadata:
  type: project
---

New feature schema files (e.g. `src/db/schema/briefings.ts`) get added and wired into
`schema/index.ts`, but the matching Drizzle migration SQL under `src/db/migrations/` is sometimes
not generated/committed. Migrations are numbered `NNNN_name.sql` (latest 0014 as of briefings review).

**Why:** Easy to forget `drizzle-kit generate` after editing schema; the app type-checks fine without
it, so the gap only surfaces at deploy/db-push time.

**How to apply:** When a review includes a new `src/db/schema/*.ts`, check that a corresponding
migration file exists. If absent, flag as 🔴 — the tables won't exist in the DB.

**Variant — partial migration (meetings review, 2026-06-18):** A migration file CAN exist yet be
incomplete. `0012_meetings.sql` creates only the `meetings` table + `tasks.meeting_id`, but the
schema defines THREE tables (meetings, meeting_assignments, meeting_assignment_targets). The two
assignment tables have no CREATE TABLE anywhere. Also the schema added a `meeting_assignment_targets.evaluated_by`
column not present in any migration. Do not stop at "a migration file exists" — diff the schema
table/column list against the SQL.

**Confirmed again — meetings Phase 2 (2026-06-18):** schema added `meeting_assignment_targets.delegated_to_user_id`
(FK→users, on delete set null). No migration generated for it. The two assignment tables STILL have no
CREATE TABLE in any migration as of 0014. Phase 2 fulfillment/evaluate flow reads/writes columns
(fulfillment_text, status, score, eval_note, evaluated_by, submitted_at, delegated_to_user_id) that the
migration set never created — entire flow is db:push-only, will break on a migrate-based deploy.

**Confirmed again — File Repository Phase 1 (2026-07-11):** `src/db/schema/files.ts` adds `folders` +
`repository_files`, wired into barrel `index.ts` (line 20). ZERO migration: grep for `repository_files` /
`"folders"` in `src/db/migrations/` = no hits (latest still 0014). Whole /files module is db:push-only.

**Confirmed again — Survey Phase 1 (2026-07-17):** `src/db/schema/survey.ts` adds 4 tables (surveys,
survey_questions, survey_question_options, survey_targets), wired into barrel `index.ts` line 24. ZERO
migration: grep for `survey_targets` / `surveys` in `src/db/migrations/` = no hits (latest STILL 0014).
Whole /surveys module db:push-only. The migration counter has been stuck at 0014 across briefings, files,
and now survey reviews — the team is clearly relying on db:push and not generating migrations at all.

**Confirmed again — Survey Phase 2 (2026-07-17):** `survey.ts` schema adds `survey_responses`
(UNIQUE(survey_id,user_id)) + `survey_answers`. grep for `survey_responses` / `survey_answers` in
`src/db/migrations/` = no hits (latest STILL 0014). submitResponse/getSurveyReport read+write these
tables — db:push-only, breaks on migrate-based deploy. Pattern fully entrenched now.
