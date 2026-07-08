---
name: pattern-date-only-string-tz-shift
description: Filter/query actions parse date-only strings with new Date() causing UTC shift + no NaN guard; from/to use mismatched tz logic
metadata:
  type: project
---

Date-range filters that accept `"yyyy-MM-dd"` query params repeatedly build bounds with bare `new Date(from)` / `new Date(to)`. Two recurring problems:

1. **UTC shift + asymmetry:** `new Date("2026-07-08")` = UTC midnight, but the `to` bound is typically set with `toDate.setHours(23,59,59,999)` which is *local* time. So `from` and `to` use different timezone bases in the same query. Seen in `getAuditLogs` (src/server/actions/audit.ts) and the export route (src/app/api/audit-logs/export/route.ts).
2. **No NaN guard:** client can pass `from=abc` → `new Date("abc")` = Invalid Date → `gte(col, NaN-date)` produces a broken/failing SQL bound. Query params are untrusted.

Fix pattern: validate with `/^\d{4}-\d{2}-\d{2}$/`, append explicit local time (`+"T00:00:00"` / `+"T23:59:59.999"`), and drop the bound if `isNaN(d.getTime())`.

**Why:** multi-tenant audit/report accuracy + untrusted query-param robustness.
**How to apply:** when reviewing any date-range filter fed from searchParams/query string, check both bounds use consistent tz handling AND reject invalid strings before passing to Drizzle gte/lte. Related: [[convention-leave-workdays-fixed]] (PG date-string slicing to avoid UTC shift).
