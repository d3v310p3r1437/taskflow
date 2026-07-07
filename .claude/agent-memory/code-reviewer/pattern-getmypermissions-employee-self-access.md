---
name: pattern-getmypermissions-employee-self-access
description: perf-eval getEvaluationById swapped requireAnyPermission→requireSession+getMyPermissions to allow employee self-access; loses FORBIDDEN semantics + relies on flat perm list
metadata:
  type: project
---

perf-eval `getEvaluationById` (Phase 2) replaced `requireAnyPermission([...EVAL_PERMS])` with `requireSession()` + `getMyPermissions()` so the evaluated employee (no manage perm) can read their own eval. Access = `hasManage || isEmployee`.

**Why:** Phase 2 self-evaluation needs the employee to load their own evaluation detail page; requireAnyPermission would throw FORBIDDEN for a plain employee.

**How to apply:**
- This is a deliberate read-access widening, not a bug. Org isolation still enforced (WHERE organizationId=orgId). :unit scope still checked when hasManage.
- BUT the catch block only maps UNAUTHENTICATED now (no FORBIDDEN branch), since requireSession only throws UNAUTHENTICATED. Correct for this action.
- `getMyPermissions()` returns `["*"]` for super-admin and a flat key list otherwise — see [[pattern-permission-not-unit-scoped]]. The `scoped` recompute here duplicates `isUnitScoped()` logic inline; if EVAL_PERMS keys ever change, two places must update.
- Mutation actions (submitSelfEvaluation/finalizeEvaluation) keep their own auth: self-eval gates on employeeUserId match, finalize on requireAnyPermission. Read-widening does NOT leak write access.
