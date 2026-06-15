---
name: pattern-approve-no-recheck
description: HR approve actions re-validate entitlement/balance at request time but NOT at approval time — stale-balance overbooking gap
metadata:
  type: project
---

UPDATE: approveLeaveRequest now DOES re-check entitlement/balance (annual-leave.ts ~505-519),
so the original overbooking gap is partly closed. Two residual gaps remain:
1. The approve-time balance re-check runs OUTSIDE a transaction, unlike requestLeave's
   guard which is inside db.transaction for TOCTOU safety. Approving two pendings
   concurrently can still both pass.
2. The HARD eligibility rules (year-spanning, 10-month, 6-month-gap) are enforced only in
   requestLeave/grantLeaveDirectly, NOT re-checked in approveLeaveRequest. A request made
   while eligible can be approved later after another leave was approved in between,
   violating 6-month spacing.

**Why:** Rules enforced at request time drift out of sync with reality by approval time
(another leave approved, entitlement shrank). requestLeave wraps its guard in a transaction;
approve does not.

**How to apply:** When reviewing two-phase request→approve HR flows, check that approve
re-runs BOTH the balance guard AND the HARD eligibility rules, ideally inside the same
transaction as the status update.
