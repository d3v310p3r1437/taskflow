---
name: pattern-chat-global-provider-seed-race
description: Chat global SSE moved to ChatProvider; two sources (provider initial fetch + ChatClient SSR seed) race on one setConversations; active-tab zeroing loses unread
metadata:
  type: project
---

Chat SSE was made global: single `useChatSSE` connection lives in `src/components/chat/ChatProvider.tsx`; per-component consumers register via `subscribeSSE(handler)` and provider fans out after applying its own conversation-list update. ChatClient no longer calls `useChatSSE` directly (double-connection avoided — confirmed correct).

**Why:** Refactor to one SSE connection for all pages + floating chat icon with unread badge (`FloatingChatIcon.tsx`, `header.tsx`).

**How to apply — recurring bugs in this design to check on future chat edits:**
- **Seed race:** ChatProvider mount runs `getMyConversations()` AND ChatClient mount seeds `initialConversations` (SSR) — both call the SAME context `setConversations`. No ordering guarantee; late provider fetch can overwrite ChatClient seed or SSE-incremented unread. ChatClient seed only fires when `initialConversations.length > 0`.
- **Active-tab unread loss:** on `new_message` for the selected conversation, ChatClient sets `unreadCount:0` unconditionally (ChatClient.tsx ~68) with no `document.hidden`/focus check — background tab marks unseen messages read.
- Provider `+1` then fan-out order (provider setConversations before subscriber loop) is what makes the +1/zero dance land on 0; it is fragile, not structurally guaranteed.
- `member_added`/`conversation_created` do full `getMyConversations()` refetch → can clobber ChatClient optimistic `openDirect` newConv (idempotent, low severity).

**FloatingChatIcon drag:** bounds only floor at 8 (`Math.max(8,...)`), no `window.innerWidth/innerHeight` ceiling → button can leave viewport. `isDragging` reset relies on onClick firing after onMouseUp; mouseup outside button leaves isDragging stuck true, swallowing next real click.
