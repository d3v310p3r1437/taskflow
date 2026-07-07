---
name: pattern-reference-query-org-scoped-good
description: perf-eval getEvaluationReferences — all 3 cross-source reference queries correctly org-scoped; validated secure baseline for aggregation reads
metadata:
  type: project
---

`getEvaluationReferences` (server/actions/performance-evaluations.ts) aggregates across three modules (tasks, meetingAssignmentTargets, scheduleEntries) for one employee/period. All three queries filter `eq(x.organizationId, orgId)` where orgId comes from `getSessionOrgId()` (session, never client). employeeId is org-validated in getEvaluationById before the call. This is a correct cross-tenant-safe aggregation pattern — use as baseline.

Note the two ID spaces it correctly distinguishes: tasks/meetingTargets key on `users.id` (assignedTo / assigneeUserId), while scheduleEntries keys on `employeeProfiles.id` (see [[pattern-schedule-entry-employeeid-is-profileid]]). getEvaluationById selects both employeeProfiles.userId and employeeId and passes each to the right query.

**Why:** multi-source read is the classic place a cross-tenant leak hides (one of N queries forgets org filter).
**How to apply:** when reviewing new reference/aggregation reads, confirm EVERY sub-query is org-filtered AND that the join key matches the source table's identity column.
