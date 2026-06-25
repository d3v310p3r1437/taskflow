---
name: pattern-rotating-filter-ignores-override
description: getRotatingPositions filter dropdown only checks position-default rotating shift, ignoring employeeShiftSettings override; diverges from matrix employee query
metadata:
  type: project
---

In `src/server/actions/monthly-schedule.ts`, `getRotatingPositions` filters positions purely via `positionShiftTypes → shiftTypes.isRotating=true`. But `fetchRotatingEmployees`/`getScheduleOrgUnits` compute the EFFECTIVE shift: `or(empShift override isRotating, posShift default isRotating)`.

Result: an employee whose position default is non-rotating but who has an `employeeShiftSettings` override to a rotating shift DOES appear in the matrix, yet their position does NOT appear in the rotating-position filter dropdown — so you cannot filter to them by position.

**Why:** the "effective shift = employee override else position default" rule (shift-types.ts comment) must be applied consistently across all three rotating queries; the position dropdown is the only one that skips the override branch.

**How to apply:** when reviewing work-schedule filter queries, check that any "rotating" filter applies the same `empShift OR posShift` effective-shift logic. Flag any query that looks at only one of the two sources. Fix = UNION the position list with positions reached via employeeShiftSettings override.

Related: [[pattern-scope-empty-set-fail-open]] (the leave query in same file is fail-closed/correct), [[pattern-schedule-entry-employeeid-is-profileid]].
