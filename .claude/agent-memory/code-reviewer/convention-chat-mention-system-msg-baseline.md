---
name: convention-chat-mention-system-msg-baseline
description: chat @mention server-validates ids against conversation members + everyone=group-only; system messages filtered from unread/sound/edit/delete/search — secure baseline
metadata:
  type: project
---

Chat @mention + system-message feature baseline (secure, do NOT re-flag the core):

- **Mention validation** (`sendMessage` in chat.ts): each `mentions[].id` must be in the conversation's `memberIds` set; `"everyone"` accepted only when `convType==="group"`. Non-members / cross-org ids silently dropped. Cap `.slice(0,50)`, dedup via `seen`, label sliced to 100. Notify fires only to member recipients (everyone→members-self; else validated ids), `void notify(...)`. Server is source of truth; client `pendingMentions` untrusted.
- **System messages** (type="system", senderId=actor, FK to users so leaving user's row still valid): excluded from unread via `ne(chatMessages.type,"system")` in getMyConversations; ChatProvider skips unread-bump + sound when `isSystem`; edit/delete/search/toggleReaction all add `ne(type,"system")`. lastMsgPreview renders system content verbatim.
- **member_role_changed** SSE event added to union, broadcast from setMemberRole + leaveGroupWithSuccessor. Removed/left user: `broadcastToMembers` reads member list AFTER the delete so they don't get the system msg; separate `member_removed` event to them; ChatProvider filters conversation out + closes mini window; ChatClient clears selection. Removed user stops seeing chat (server getMessages re-checks membership too).

Only residual gaps live in [[pattern-leavegroup-admin-promotion-nondeterministic]] (last-admin race + leaveGroupWithSuccessor privilege gap). Mention `label` is client-supplied display-only (not verified vs real name) → 🔵 spoof-own-message-display only.
