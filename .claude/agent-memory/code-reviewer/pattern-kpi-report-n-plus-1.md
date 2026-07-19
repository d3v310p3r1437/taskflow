---
name: pattern-kpi-report-n-plus-1
description: getKpiReport org scope fans out computeUserKpi per user (Promise.all over ~200), each doing profile+defs+manual+per-auto-metric queries → pool saturation
metadata:
  type: project
---

`getKpiReport` (org scope) does `Promise.all(targetUsers.map(computeUserKpi))` over up to ~200 users.
Each `computeUserKpi` runs: 1 profile query + 1 defs query + (manual values query) + a nested
`Promise.all` over auto-metric defs where each metric helper (getTaskStats/getQuizStats/…) is its own
SQL. ~8 queries/user × 200 = ~1600 concurrent queries per report call. Auto-metric helpers are also
re-run (not memoized) when a user has 2 KPIs sharing one source (e.g. task_completion + task_count → getTaskStats twice).

**Why:** scale target is ~200 users / ~200 concurrent; a few simultaneous report loads can exhaust the
PG connection pool and time out.
**How to apply:** flag as 🟡 perf on any KPI-report / dashboard-fan-out change. Suggest: batch metric
queries across users (single grouped query per source), bounded concurrency, or precomputed snapshots.

Related: [[convention-kpi-metrics-single-source]]
