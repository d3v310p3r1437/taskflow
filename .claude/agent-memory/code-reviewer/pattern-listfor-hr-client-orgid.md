---
name: pattern-listfor-hr-client-orgid
description: listOrgUnitsForHr/listPositionsForHr trust client-supplied organizationId — cross-tenant read of unit/position names
metadata:
  type: feedback
---

`listOrgUnitsForHr(organizationId)` and `listPositionsForHr(organizationId)` in `src/server/actions/employee-employment.ts` accept `organizationId` as a parameter and query it directly after only `requirePermission("hr:read")`. No check that the passed orgId equals the session org → any hr:read user can enumerate another org's unit/position names by passing a different orgId.

**Why:** CLAUDE.md: "Never trust a client-supplied organizationId — read orgId from session." These are select-list helpers but still leak tenant metadata.

**How to apply:** flag any action signature `(organizationId: string)` where the org is taken from the argument rather than `getSessionOrgId()`. Should derive orgId from session (or for super-admin, allow the param). Same class as [[pattern-superadmin-org-guard]] and [[convention-org-isolation-fk]].
