---
name: pattern-leavegroup-admin-promotion-nondeterministic
description: chat group multi-admin rewrite — read+branch+mutate now inside tx (good) but no row-lock/FOR UPDATE → last-admin invariant race; leaveGroupWithSuccessor lacks admin-role check
metadata:
  type: project
---

chat-group.ts was rewritten to a multi-admin model. The old "auto-promote others[0], read outside tx" concern is RESOLVED: `leaveGroup` now returns `needs_successor` when a sole admin leaves with others present, and `leaveGroupWithSuccessor` does explicit promote+self-delete inside ONE `db.transaction`. read+branch+mutate is now transactional.

Two residual gaps to still flag:

1. **Last-admin invariant race (no row lock).** `setMemberRole`, `leaveGroup`, `leaveGroupWithSuccessor` all read `allMembers` with a plain `select` inside the tx (READ COMMITTED, no `FOR UPDATE`, no advisory lock). Concurrent demotions of two *different* admins (or demote + leave) each read `adminCount=2`, both pass the `adminCount<=1` guard, both commit different rows → group ends with **0 admins**. Same TOCTOU class as [[pattern-leave-balance-not-atomic-vs-grant]]. Fix: `pg_advisory_xact_lock(hashtext(conversationId))` or `SELECT ... FOR UPDATE` on the member rows at top of tx. Low concurrency (200 users) so 🟡.

2. **leaveGroupWithSuccessor privilege gap.** It never checks `membership.role === "admin"`. Any plain member can call it to promote an arbitrary member to admin (then leaves). Bypasses the "only admin can setMemberRole" rule = non-admin can mint an admin. 🟡. Fix: require caller is admin, or restrict promotion to the sole-admin-leaving case.

**How to apply:** for group/role mutations, flag when a last-X invariant is checked via plain select without row/advisory lock; and flag mutation entrypoints that skip the `membership.role==="admin"` guard other actions enforce.
