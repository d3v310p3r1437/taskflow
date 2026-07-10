---
name: pattern-directkey-unique-ignores-soft-delete
description: conversations.directKey uniqueIndex is global (no deletedAt/orgId in it) so a soft-deleted 1:1 chat permanently blocks re-creating that pair
metadata:
  type: project
---

Chat Phase 3 added `conversations.directKey varchar(73)` = `[a,b].sort().join("_")` + `uniqueIndex("conversations_direct_key_unique").on(directKey)`.

The unique index is on `directKey` ALONE — it does NOT include `deletedAt` (nor org, but directKey embeds both user ids so cross-org collision is impossible in practice).

**Why:** getOrCreateDirectConversation looks up with `and(eq(directKey), isNull(deletedAt))`. If a direct conv is ever soft-deleted, the lookup skips it (deletedAt set) but the INSERT still carries the same directKey → hits the unique index → onConflictDoNothing returns no row → the fallback `select ... where directKey AND isNull(deletedAt)` finds nothing → `conflict!.id` is undefined → throws → generic "Чат үүсгэхэд алдаа". The pair can never chat again.

**How to apply:** Today direct convs are never soft-deleted (only groups via leaveGroup/deleteGroup), so it is latent. If direct-delete is ever added, flag immediately. Correct fix = partial unique index `WHERE deleted_at IS NULL`, which Drizzle expresses via `.where(isNull(t.deletedAt))` on uniqueIndex. Related: [[pattern-direct-conversation-dup-race]] (this directKey work was the intended fix for that race — and it does fix the live-race case correctly).
