---
name: convention-conflict-check-orgunit-scope
description: leave conflict-check core trusts orgUnitId as org-scoped; callers must org-validate the unit/profile before invoking checkConflictsCore
metadata:
  type: project
---

checkConflictsCore (server/actions/leave-rules.ts) filters leaveOverlapRules,
employeeAppointments and annualLeaveRequests by orgUnitId ONLY — no organizationId
predicate. This is safe because orgUnitId belongs to exactly one org and every public
caller (checkLeaveConflictsForProfile, checkLeaveConflictsAsEmployee, write actions)
validates the unit/profile org ownership first. Overlap is correctly scoped per-unit
here, which is the intended fix for the org-wide overlap noise (see
[[pattern-calendar-overlap-scope]]).

**Why:** The earlier calendar overlap defect counted org-wide; this rules engine counts
per orgUnit, which is operationally correct (who covers whom inside a unit).

**How to apply:** When reviewing new callers of checkConflictsCore or similar
unit-scoped helpers, confirm the caller org-validates the unit/profile BEFORE calling —
the core itself has no org guard. A caller that passes a client-supplied orgUnitId
without ownership check would leak cross-org leave counts.
