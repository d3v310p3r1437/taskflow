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
