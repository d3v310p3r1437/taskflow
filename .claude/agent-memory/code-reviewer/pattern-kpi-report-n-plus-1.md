---
name: pattern-kpi-report-n-plus-1
description: getKpiReport N+1 RESOLVED in KPI Phase 2 — now computeUsersKpi batch (≤5 grouped source queries); single path (getMyKpi/getKpiForUser) unchanged
metadata:
  type: project
---

RESOLVED (KPI Phase 2). `getKpiReport` now calls `computeUsersKpi(compute.ts)` batch instead of
`Promise.all(computeUserKpi)`. Query count = profiles(1)+defs(1)+manual(1)+metric sources(≤5),
independent of user count. `metrics.ts` gained per-source `*Batch` helpers (GROUP BY user_id, replicating
each single helper's FILTER/where/rounding exactly) + `buildUsersMetricResolver`. Single path
(`getMyKpi`/`getKpiForUser` → `computeUserKpi`) deliberately kept on single `computeAutoMetric` so
eval/dashboard values carry no batch risk; both share pure `assembleSummary` + `isKpiApplicable`.

Verified parity holds: FILTER clauses/rounding identical single vs batch; resolver defaults match single
(count→0, percent/avg→null via `?? 0` / `?? null`); scopeCond→JS `isKpiApplicable` filter yields same
applicable set; no-profile/empty-userIds/empty-user all match single EMPTY.

**Primary-pick determinism (updated).** compute.ts now adds `.orderBy(userOrgUnits.orgUnitId)` to BOTH
computeUserKpi (`.limit(1)`) and computeUsersKpi (batch first-wins). Batch sort is global by orgUnitId only,
but since it's a total order the per-user subsequence is still ascending → first-wins picks the same
min-orgUnitId primary as single's orderBy+limit1. Prior single↔batch divergence for multi-isPrimary users
is RESOLVED for the common case (distinct orgUnitIds). Residual: two isPrimary rows with the SAME orgUnitId
(diff positionId) leave the tie unresolved in both → still nondeterministic; extreme edge.

**🟡 enterKpiValue divergence (kpi.ts ~L299-303):** its position lookup for scope-applicability still uses
`.where(userId, isPrimary=true).limit(1)` with NO orderBy. For a multi-isPrimary user on a position-scoped
MANUAL KPI, enterKpiValue may allow/deny based on a different primary than compute now deterministically
picks → an entered value can be accepted yet never surface in report/my-kpi (or a valid value rejected).
Fix: add `.orderBy(userOrgUnits.orgUnitId)` to match compute.

**How to apply:** do NOT re-flag getKpiReport as N+1. If a new `*Batch` helper is added, check it byte-mirrors
the single helper's FILTER/where/rounding and that the resolver default (0 vs null) matches the metric type.

Related: [[convention-kpi-metrics-single-source]], [[convention-kpi-single-batch-parity]]
