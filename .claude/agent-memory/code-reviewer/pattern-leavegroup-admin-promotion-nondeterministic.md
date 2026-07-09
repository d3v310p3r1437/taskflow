---
name: pattern-leavegroup-admin-promotion-nondeterministic
description: chat leaveGroup promotes others[0] to admin with no ORDER BY; arbitrary promotion + membership mutations outside membership-read transaction
metadata:
  type: project
---

chat-group.ts `leaveGroup`: when the sole admin leaves, it promotes `others[0]` to admin. `others` derives from a `select` with **no ORDER BY**, so the promoted member is DB-arbitrary (not oldest/joinedAt). Also the `allMembers` read that decides the branch happens **outside** the transaction that mutates — two concurrent leaves can both read `others.length>0` and both promote/delete, or a concurrent removeGroupMember can empty the group between read and write.

**Why:** group management has no advisory lock; membership row-set is read then acted on in a separate statement. Similar to [[pattern-leave-balance-not-atomic-vs-grant]] TOCTOU class.

**How to apply:** flag when a role-promotion / last-member decision reads membership then mutates in separate queries. Recommend: order promotion candidate by joinedAt, and do the read+branch+mutate inside one `db.transaction` with a row lock (or advisory lock on conversationId).
