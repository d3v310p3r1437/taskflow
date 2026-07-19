---
name: convention-kpi-metrics-single-source
description: KPI Phase 1 — src/lib/kpi/metrics.ts is single-source for eval references + KPI; getEvaluationReferences refactor is behavior-preserving; scope combined SQL+JS fail-closed
metadata:
  type: convention
---

KPI Phase 1 (commit 522c15c) baseline — verified secure, do NOT re-flag these:

**metrics.ts single-source refactor.** `getEvaluationReferences` (performance-evaluations.ts) was
refactored to call `getTaskStats/getMeetingStats/getScheduleStats/getServiceRequestStats/getQuizStats`
from `src/lib/kpi/metrics.ts`. Verified byte-equivalent behavior: FILTER-based COUNT/AVG == old
WHERE-based; round1 == old `Math.round(x*10)/10`; cohortDivisor = received - rejectedCohort;
quiz best-%-per-quiz groupBy identical. Only a new `kpi` block was added to EvaluationReferences.
When reviewing future eval-reference edits, this equivalence is the contract — flag any drift.

**Scope logic (compute.ts computeUserKpi).** Combined guard: SQL `scopeCond` (all + user + position=primaryPos)
AND JS `.filter` (user→scopeId===userId, position→positionId!=null && scopeId===positionId). When primary
positionId is null, position-scoped KPIs are fail-closed (excluded). No cross-position/cross-user leak.

**Fail-safe.** fulfillmentPct = `actual!=null && target>0 ? … : null` (target 0/neg → null).
totalScore = weighted avg over items with `fulfillmentPct!=null && weight>0`; `weightTotal>0 ? … : null`.
NOTE: schema weight default=0 → a KPI contributes nothing to total until an admin sets weight>0 (by design).

**Org isolation solid.** All reads/writes use `getSessionOrgId()`; buildDefinitionValues org-validates
position/user scopeId; enterKpiValue org-validates def(manual-only)+user; kpiValues stamps session orgId.

**Permissions.** kpi:manage on create/update/setActive/enterKpiValue + listKpiDefinitions.
getKpiReport/getKpiForUser 3-tier: *|hr:read|kpi:manage→org, hr:read:unit→getUnitScopeIds (empty→fail-closed
emptyReport/FORBIDDEN), else self. Report page.tsx has no server guard but action degrades to self scope (safe).

Related: [[pattern-kpi-report-n-plus-1]] [[pattern-perf-eval-references-org-scoped-good]]
