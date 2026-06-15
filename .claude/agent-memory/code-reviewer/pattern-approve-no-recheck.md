---
name: pattern-approve-no-recheck
description: HR approve actions re-validate entitlement/balance at request time but NOT at approval time — stale-balance overbooking gap
metadata:
  type: project
---

approveLeaveRequest (annual-leave.ts) commits a pending request to approved without
re-checking remaining entitlement. The balance check lives only in requestLeave.

**Why:** Multiple pending requests can each individually pass the request-time check
(each sees the others as "pending" and within budget), but approving them one by one
has no guard, so total approved can exceed entitlement. Also entitlement can shrink
between request and approval.

**How to apply:** When reviewing any two-phase request→approve HR flow, check that the
approve action re-runs the balance/entitlement guard against current approved+pending
totals, not just the request action.
