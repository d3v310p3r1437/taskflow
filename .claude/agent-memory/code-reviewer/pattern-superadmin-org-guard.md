---
name: pattern-superadmin-org-guard
description: getSessionOrgId throws/returns own org for super-admins; org-equality guards in write actions break super-admin cross-org review
metadata:
  type: project
---

UPDATE (ed8524a era): approveLeaveRequest/rejectLeaveRequest/grantLeaveDirectly now use
the `superAdmin ? null : await getSessionOrgId()` pattern and guard with `if (orgId && ...)`,
so super-admins (orgId=null) skip the org-equality check. This matches listLeaveRequests.
The original read/write mismatch in the annual-leave module is RESOLVED.

ORIGINAL ISSUE (kept for context): getSessionOrgId() reads the acting user's own
users.organizationId and never returns null; equality guards that call it directly
block super-admin cross-org writes.

**Why:** A super-admin can SEE cross-org requests in the list but, with a direct
getSessionOrgId equality guard, cannot approve/reject them. Inconsistent isolation
model between read and write actions.

**How to apply:** When a read action has a super-admin bypass branch, verify the matching
write actions either apply the same bypass or intentionally restrict. Flag mismatches.
