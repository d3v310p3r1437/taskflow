---
name: pattern-createemployee-no-transaction
description: createEmployee does users+accounts+profile inserts as 3 separate statements, not a transaction — orphan rows on partial failure
metadata:
  type: feedback
---

`createEmployee` in `src/server/actions/employees.ts` performs three sequential `db.insert` calls (users → accounts(credential) → employeeProfiles) outside any `db.transaction()`. A failure after the first/second insert leaves an orphan user and/or Better-Auth credential account.

Also: email/register uniqueness is checked via SELECT-then-INSERT (TOCTOU) with no transaction and reliance on DB unique constraint.

**Why:** CLAUDE.md requires multi-step mutations (create + related inserts) be wrapped in `db.transaction()`. Auth account + profile creation is exactly this case; partial state corrupts login.

**How to apply:** when reviewing createEmployee-style actions (and any action doing >1 insert across related tables), require a transaction. Contrast with the employment actions (terminateEmployment, transferAppointment, startLeave) which DO use db.transaction correctly — create-paths are the gap.
