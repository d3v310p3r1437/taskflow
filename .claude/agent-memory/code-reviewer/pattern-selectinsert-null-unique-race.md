---
name: pattern-selectinsert-null-unique-race
description: findOrCreate SELECT-then-INSERT races; PG UNIQUE treats NULL as distinct so null-FK rows duplicate even with constraint
metadata:
  type: project
---

findOrCreateSchedule (monthly-schedule.ts) does SELECT → if-absent INSERT with no `onConflictDoNothing`. Two concurrent page loads for the same (org, year, month, orgUnitId) both miss the SELECT and both INSERT.

**Why:** The `uq_monthly_schedule` UNIQUE includes `orgUnitId`, which is nullable. PostgreSQL treats NULL as distinct in UNIQUE constraints, so the "Бүх нэгж" (orgUnitId=null) case has NO duplicate protection at all — the constraint never fires. For non-null orgUnitId the constraint fires but the bare INSERT has no conflict handler, so the race surfaces as an unhandled 23505 error instead of a clean re-select.

**How to apply:** For any findOrCreate header pattern with a nullable column in the UNIQUE key: add `.onConflictDoNothing()` + re-SELECT, and add a partial unique index `WHERE org_unit_id IS NULL` (or use a sentinel) to cover the null case. Same shape likely recurs in other "get-or-create per period" headers. Related: [[pattern-missing-drizzle-migration]] (these tables also lack a migration).
