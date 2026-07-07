---
name: convention-onconflict-returning-order
description: Canonical Drizzle insert chain in this repo is .onConflictDoNothing().returning() — perf-evaluations reversed it to .returning().onConflictDoNothing() (works but off-convention)
metadata:
  type: feedback
---

Repo canonical Drizzle upsert-then-read chain: `.values(...).onConflictDoNothing().returning({...})` — see monthly-schedule.ts, public-holidays.ts, meetings.ts.

**Why:** consistency; reads left-to-right as "insert, on conflict skip, return survivors". The `!row` check that follows depends on returning being empty on conflict — both orders produce the same runtime SQL in Drizzle (builder reorders ON CONFLICT before RETURNING), so the reversed order is NOT a functional bug.

**How to apply:** initiateEvaluation in performance-evaluations.ts wrote `.returning(...).onConflictDoNothing()` (reversed). Flag as 🟡/style only, not 🔴 — the `!row` conflict-detection still works. Suggest matching repo order for readability.
