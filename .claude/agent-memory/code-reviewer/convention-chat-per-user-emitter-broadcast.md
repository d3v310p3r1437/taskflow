---
name: convention-chat-per-user-emitter-broadcast
description: Chat SSE fan-out is secure by design — sendMessage fetches conversation members from DB and emits per-userId; membership+org guards duplicated on every action
metadata:
  type: project
---

Internal Chat module (src/server/actions/chat.ts + src/app/api/chat/stream/route.ts) validated-secure baseline for review:

- SSE route subscribes by `session.user.id` (Better-Auth), 401 on missing session. `chatEmitter.emit(userId, payload)` is per-user, so broadcast can only reach a member if `sendMessage` puts their id in the loop.
- `sendMessage` broadcast list = fresh DB query of `conversationMembers` for that conversation (not a client-supplied list) → cannot leak to outsiders.
- getMessages / sendMessage each re-run the same membership+org guard: `conversationMembers` join `conversations` on `organizationId = sessionOrg` AND `userId = session`. Org id always from session, never client.
- markAsRead scoped by `userId = session.user.id` (fail-closed even without org filter).

**Why:** documents the secure pattern so future chat edits (group chat, add-member, delete) are measured against it — the guard must stay duplicated per action, and any new broadcast must derive recipients from DB members, never from request payload.

**How to apply:** if a new chat action skips the membership-join guard, trusts a client conversationId without the org-scoped conversations join, or emits to a caller-provided recipient set, flag it. Open gaps in this module: [[pattern-direct-conversation-dup-race]] (dup 1:1 race), cursor NaN guard ([[pattern-date-only-string-tz-shift]]), and missing migration ([[pattern-missing-drizzle-migration]]).
