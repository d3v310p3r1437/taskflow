---
name: pattern-chat-edit-delete-skips-conversation-deletedat
description: chat editMessage/deleteMessage/toggleReaction guard only chat_messages.deletedAt+org, not parent conversation.deletedAt; membership branches DO join conversations w/ deletedAt
metadata:
  type: project
---

editMessage / deleteMessage / toggleReaction resolve the target row by
`chat_messages.id + organizationId + isNull(deletedAt)` only. They then load
members by bare `conversationMembers.conversationId` (no conversations JOIN),
so a soft-deleted parent conversation (`conversations.deletedAt` set) still
allows editing/deleting/reacting to its messages.

Contrast: getMessages / sendMessage / sendTyping / searchMessages all gate
membership via `innerJoin(conversations, ... isNull(conversations.deletedAt))`.
The edit/delete/reaction trio diverge from that norm.

**Why:** groups can be soft-deleted (conversation_deleted SSE event exists);
after delete, message-level mutations should be closed too for consistency.

**How to apply:** low severity (soft-deleted convs are hidden from UI, and org
guard still holds so no cross-tenant leak) — flag as 🟡 consistency, not 🔴.
The real fix is to join conversations + isNull(deletedAt) in the initial
select of editMessage/deleteMessage/toggleReaction, matching the membership
pattern the other actions use.
