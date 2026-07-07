---
name: pattern-perf-eval-references-org-scoped-good
description: performance-evaluations getEvaluationReferences — all 3 sub-queries org-filtered; correct ID semantics (tasks/meeting use users.id, schedule uses profile.id); secure baseline
metadata:
  type: project
---

`getEvaluationReferences` in src/server/actions/performance-evaluations.ts is the secure baseline for the perf-eval Үе 1 module — mirrors [[pattern-reference-query-org-scoped-good]].

All three parallel sub-queries filter `organizationId = orgId` (session-derived), AND join keys match each table's actual identity semantics — the tricky part:
- tasks: `assignedTo = userId` (tasks.assignedTo references **users.id**, NOT employeeProfiles.id)
- meetingAssignmentTargets: `assigneeUserId = userId` (references **users.id**)
- scheduleEntries: `employeeId = employeeId` (schedule FK is **employeeProfiles.id**, per [[pattern-schedule-entry-employeeid-is-profileid]])

**Why:** perf-eval joins three heterogeneous sources; two keyed by users.id, one by profile.id. Caller `getEvaluationById` resolves both `employeeId` (profile) and `employeeUserId` (via employeeProfiles.userId join) and passes both — correct.

**How to apply:** When reviewing perf-eval Үе 2 additions (self-eval, final score), confirm any new source query keeps org filter + uses the correct id (users.id vs profile.id). Do NOT flag the mixed id usage as a bug — it is correct by table design.
