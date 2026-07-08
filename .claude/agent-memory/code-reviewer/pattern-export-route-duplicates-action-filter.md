---
name: pattern-export-route-duplicates-action-filter
description: Excel export API routes hand-copy the where-building logic from the sibling server action; drift risk when filters change
metadata:
  type: project
---

Excel/CSV export GET routes under src/app/api/*/export/route.ts re-implement the exact filter/where-building block from the matching server action instead of sharing it. Example: src/app/api/audit-logs/export/route.ts duplicates the conditions[] block from getAuditLogs (src/server/actions/audit.ts). Both currently identical (org filter from session, super-admin=null, action/actorId/result/search/from/to), so semantically correct — but adding a filter to one and not the other silently desyncs table view vs exported file.

Export routes DO correctly re-run requirePermission + getSessionOrgId + isSuperAdmin independently (good — API routes are a separate entry point, not covered by the action's guard).

**Why:** maintainability; export must match on-screen filtered result.
**How to apply:** when a new filter is added to a list server action, check the sibling export route got the same condition. Prefer extracting a shared buildWhere() helper. Formula-injection guard (`^[=+\-@]` → prefix `'`) is present and correct here — see [[pattern-client-export-no-sanitize]] for the client-side variant that lacked it.
