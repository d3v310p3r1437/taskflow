---
name: convention-audit-log
description: Audit-log Phase 2 conventions — writeAuditLog placement, metadata sensitivity, org source, action key naming
metadata:
  type: project
---

Audit logging added project-wide (Phase 2, uncommitted working tree as of 2026-07-08). `writeAuditLog` in src/lib/audit.ts is a raw DB insert, swallows its own errors, always called as `void writeAuditLog(...)`.

**Rules (from CLAUDE.md + task brief):**
- All calls `void`, OUTSIDE `db.transaction()`, AFTER mutation + AFTER revalidate/notify siblings. Verified compliant across tasks/annual-leave/meetings/roles/perf-eval/announcements/daily-briefing/employees/employee-change-requests/employee-extra/hr-file-upload/monthly-schedule/work-schedule.
- `organizationId` must come from session (`getSessionOrgId()`) or a DB-fetched record's org, NEVER client input. All observed calls comply.
- Metadata must NOT contain register numbers, phone, email, passwords. Filenames + ids + counts + dates are considered OK.
- Action key naming: dot-namespaced `resource.verb_past` (e.g. `task.created`, `leave.approved`, `permission.revoked`, `auth.login`). `permission.role_updated`/`permission.granted`/`permission.revoked` for RBAC.
- New permission `audit:read` gates getAuditLogs (src/server/actions/audit.ts); given to org-admin + super-admin; super-admin sees all orgs (orgId=null), others org-filtered.
- auth.login / auth.logout logged in src/lib/auth/server.ts hooks (session.create.after + before /sign-out); wrapped in try/catch so audit never blocks auth. users table HAS a `name` column (in addition to firstName/lastName) — actorName uses session.user.name.

**Why:** compliance/traceability for multi-tenant platform.
**How to apply:** when reviewing new mutations, check they emit an audit call matching this shape; flag free-text user input (reason, note) placed in metadata as a sensitivity risk.

**Known gaps found in this review (2026-07-08):**
- annual-leave.ts requestLeave (metadata.reason) + rejectLeaveRequest (metadata.reviewNote) put user free-text into metadata. Leave reason can carry medical/personal detail → borderline vs "no sensitive data" rule.
- requestLeave audit omits targetId (insert has no .returning(); id never captured) while sibling leave audits set it.
- daily-briefing.acknowledgeBriefing is a mutation (tx) with no audit call — likely intentional (high-volume, low-value) but no briefing:acknowledged event exists.
