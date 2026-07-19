---
name: convention-kpi-single-batch-parity
description: KPI keeps a single-user path (computeUserKpi) and a batch path (computeUsersKpi) side by side; batch must mirror single exactly. Review checklist for new metrics.
metadata:
  type: convention
---

KPI compute has two parallel paths that MUST produce identical output for the same user:
- single: `computeUserKpi` → per-def `computeAutoMetric` (METRIC_REGISTRY in metrics.ts). Used by
  `getMyKpi`, `getKpiForUser`. Kept on single path on purpose so eval-reference/dashboard values are risk-free.
- batch: `computeUsersKpi` → `buildUsersMetricResolver` over `*Batch` GROUP BY helpers. Used by `getKpiReport`.

Both funnel through the pure functions `assembleSummary` (weighted avg, fulfillmentPct, grade) and
`isKpiApplicable` (scope filter) so item/score/grade assembly can't drift.

**Why:** the batch path exists only for N+1 perf ([[pattern-kpi-report-n-plus-1]]); if a `*Batch` helper's
FILTER/where/rounding diverges from its single sibling, report numbers silently disagree with the
employee's own /kpi view.

**How to apply — when a new auto-metric or `*Batch` helper is added, verify:**
1. Batch SQL FILTER/where clauses byte-mirror the single helper (period via FILTER not WHERE; same
   status/mode/isDayOff filters; same `::int` / round1 / *1000/10 rounding).
2. Resolver default for a missing map entry matches the single helper's empty-row return:
   count metrics → `?? 0`, percent/avg metrics → `?? null`. Wrong default = 0-vs-null bug.
3. `neededMetrics` guard (`isAutoMetric`) and the assemble-step guard use the same predicate.
4. Register the metric in BOTH METRIC_REGISTRY (single) and the resolver switch (batch).

Primary-pick: compute.ts now `.orderBy(userOrgUnits.orgUnitId)` in BOTH single+batch → deterministic,
single↔batch agree (distinct orgUnitId). But enterKpiValue's own primary lookup still lacks orderBy →
🟡 applicability can disagree with compute for multi-isPrimary + position-scoped manual KPI.
Residual: same-orgUnitId double-primary still nondeterministic. See [[pattern-kpi-report-n-plus-1]].
