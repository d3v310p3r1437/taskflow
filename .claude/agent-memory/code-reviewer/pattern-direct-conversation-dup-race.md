---
name: pattern-direct-conversation-dup-race
description: getOrCreateDirectConversation dedups direct chats via app-level self-join only; no DB constraint → concurrent race creates duplicate 1:1 conversations
metadata:
  type: project
---

`getOrCreateDirectConversation` (src/server/actions/chat.ts) prevents duplicate direct (1:1) conversations by SELECTing an existing conversation via a `conversationMembers` self-join (cm1=me, cm2=other) before inserting. There is NO DB uniqueness backing this.

**Why:** Two simultaneous calls both read `existing.length === 0` and each create a new direct conversation + member rows → two parallel 1:1 threads for the same pair. `conversation_members` only has `UNIQUE(conversation_id, user_id)`, which does not constrain the pair-level identity.

**How to apply:** When reviewing any find-or-create of a symmetric relationship (direct chat, pairing), flag app-level SELECT-then-INSERT as a race. Fix = canonical-pair partial unique index (`least(a,b)||greatest(a,b)`) or `pg_advisory_xact_lock(hashtext(pairKey))` inside the tx — same shape as [[convention-leave-advisory-lock]]. Related generic pattern: [[pattern-selectinsert-null-unique-race]].
