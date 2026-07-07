---
name: pattern-dashboard-scope-mixed-filter
description: getEvaluationDashboard uses baseWhere for 2 sub-queries but hand-rebuilds and() with ...scopeFilter for other 2; both correct but easy to drop scopeFilter on the rebuilt ones
metadata:
  type: project
---

`getEvaluationDashboard` (performance-evaluations.ts) runs 4 parallel sub-queries. Two (stats, trend) reuse the shared `baseWhere = and(eq(org), ...scopeFilter)`. The other two (scoreRows, performerRows) hand-rebuild `and(eq(org), eq(status,'completed'), ...scopeFilter)` instead of reusing baseWhere (because they need the extra status filter).

**Why:** All 4 currently include scopeFilter, so unit-scope isolation holds. But the split style means a future edit to scoreRows/performerRows can silently drop `...scopeFilter` and leak other units into the dashboard — no shared guard forces it.

**How to apply:** When reviewing dashboard/aggregation actions, verify EVERY hand-built where() clause (not just the baseWhere ones) includes the scope filter. Prefer suggesting callers thread scopeFilter through all branches.
