---
name: pattern-chat-unread-no-visibilitychange
description: ChatClient zeros unread only in selectConversation + when tab visible on new_message; no visibilitychange handler to clear stale unread on tab refocus
metadata:
  type: project
---

ChatClient deliberately does NOT zero unread when a `new_message` arrives while `document.hidden` (correct — user is away). But there is no `visibilitychange` listener, so when the tab becomes visible again on the ALREADY-selected conversation, unread is never cleared and `markAsRead` is not re-called. `markAsRead` only fires in `selectConversation` (i.e. switching convs), not on refocus.

**Why:** document.hidden guard was added to avoid marking-as-read in a background tab, but the complementary "clear on refocus" half was omitted.

**How to apply:** Fix = add a `visibilitychange` effect in ChatClient that, when `!document.hidden && selectedIdRef.current`, calls `markAsRead(id)` + sets that conv's unreadCount to 0. Relates to [[pattern-chat-global-provider-seed-race]].
