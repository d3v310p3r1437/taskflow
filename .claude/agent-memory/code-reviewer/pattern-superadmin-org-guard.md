---
name: pattern-superadmin-org-guard
description: getSessionOrgId throws/returns own org for super-admins; org-equality guards in write actions break super-admin cross-org review
metadata:
  type: project
---

getSessionOrgId() reads the acting user's own users.organizationId and never returns
null. listLeaveRequests handles super-admins specially (orgId=null → no org filter),
but approveLeaveRequest/rejectLeaveRequest call getSessionOrgId() directly and compare
req.organizationId !== orgId.

**Why:** A super-admin can SEE cross-org requests in the list (listLeaveRequests skips
the filter for them) but cannot approve/reject them — the equality guard rejects with
"Эрх байхгүй" because the request's org != super-admin's own org. Inconsistent isolation
model between read and write actions.

**How to apply:** When a read action has a super-admin bypass branch, verify the matching
write actions either apply the same bypass or intentionally restrict. Flag mismatches.
