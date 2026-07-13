---
name: pattern-report-action-hr-read-baseline
description: Manager report server actions (service-requests getRequestReport) — org+permission secure baseline, completionRate divisor, FILTER-clause counts
metadata:
  type: project
---

`getRequestReport()` in `src/server/actions/service-requests.ts` is the reviewed-secure baseline for aggregate report actions.

**Why:** Reports run org-wide cross-user queries, so org isolation + permission must be airtight; reviewed clean 2026-07-13.

**UPDATE 2026-07-13 (rewrite):** getRequestReport is now 3-LEVEL scoped, NOT requireAnyPermission-gated. It uses `getMyPermissions()` (never throws FORBIDDEN — see [[pattern-permission-not-unit-scoped]]): `*`/`hr:read`→org (assigneeCond undefined), else `hr:read:unit`→unit (getUnitScopeIds + userOrgUnits.isPrimary=true INNER JOIN → excludes no-primary employees, see [[pattern-unit-scope-no-primary-excluded]]), else→self (assigneeId=userId). Every authenticated user reaches self-scope by design; report page no longer redirects for self, RequestListClient always shows Тайлан link (no permission gate). catch only maps AuthError.UNAUTHENTICATED. Date filter now uses `::date` casts + `0001-01-01`/`9999-12-31` sentinel in FILTER (no-range = match-all). completionRate divisor is COHORT receivedCohort-rejectedCohort (created_at window), while completedCount metric is action-based (completed_at). The "requireAnyPermission first" bullet below is STALE for this action.
- ~~`await requireAnyPermission(["hr:read"])` first~~ (super-admin auto-passes, returns input array — see [[pattern-isscoped-superadmin-divergence]]), then `getSessionOrgId()`; client-supplied orgId never trusted.
- Every sub-query in the Promise.all filters `eq(serviceRequests.organizationId, orgId)` via shared `baseWhere`; date filters appended into baseWhere so all sub-queries stay consistent.
- Counts via `COUNT(*) FILTER (WHERE status = ...)` — single scan, not N queries.
- completionRate divisor = `receivedCount - rejectedCount`, `null` when divisor <= 0 (avoids div-by-zero AND doesn't punish for rejected). Same formula reused in [[pattern-aggregate-over-incomplete-set]] context — but here rejected are EXCLUDED from denominator, not treated as 0.
- catch tests `err instanceof AuthError && err.code === "FORBIDDEN"` — correct (code not message, see [[pattern-autherror-message-vs-code]]).
- endDate filter does `setHours(23,59,59,999)` for inclusive day; startDate raw. `new Date("yyyy-MM-dd")` is UTC-midnight (see [[pattern-date-only-string-tz-shift]]) — for a coarse manager report this TZ skew is tolerable, not flagged.

Recharts axis/grid colors are inline hex literals keyed off resolvedTheme (not hsl(var()) tokens) — this is the established chart convention in the repo, do NOT flag as hardcoded-color violation (charts are the documented exception; see [[pattern-recharts-hsl-var-broken]]).
