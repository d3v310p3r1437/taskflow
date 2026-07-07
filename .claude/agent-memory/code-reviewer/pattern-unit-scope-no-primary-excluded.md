---
name: pattern-unit-scope-no-primary-excluded
description: :unit-scoped perf-eval queries INNER JOIN userOrgUnits.isPrimary=true → employees with no primary-unit row are silently invisible/unreachable
metadata:
  type: project
---

Performance-evaluations `:unit` scope (evaluation:manage:unit) resolves scoped employees via INNER JOIN on `userOrgUnits.isPrimary = true` (getScopedEmployeeProfileIds, and initiateEvaluation in-scope check). An employee whose userOrgUnits has NO isPrimary=true row is excluded from list, initiate, getById scope — consistently fail-CLOSED (never leaks), but also unreachable by a unit-scoped evaluator.

**Why:** isPrimary has no DB uniqueness/NOT-NULL-per-user guarantee (schema/users.ts: isPrimary default false, no constraint). HR createEmployee may leave a user with only non-primary units or none.

**How to apply:** This is a correctness/completeness gap, not a security hole — do NOT flag as a leak. Flag as 🟡 if user reports "manager can't see employee X": likely X has no isPrimary row. Same isPrimary INNER-JOIN pattern recurs in HR employees.ts. If a future action uses the same pattern for a WRITE that should include all units, that IS worth flagging.
