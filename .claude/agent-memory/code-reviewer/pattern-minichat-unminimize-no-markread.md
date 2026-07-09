---
name: pattern-minichat-unminimize-no-markread
description: MiniChatWindow mount markAsRead effect keyed only on conversationId; unminimize (isMinimized false) never re-fires, so unread stays after reopening a minimized window
metadata:
  type: project
---

`src/components/chat/MiniChatWindow.tsx` mark-as-read logic covers three entry points but MISSES unminimize:
- mount effect (~93-106) keyed on `[conversationId, setConversations]` — fires once
- new_message SSE handler (~132) marks read only if `!minimizedRef.current && !document.hidden`
- visibilitychange handler (~198) marks read on tab refocus if `!minimizedRef.current`

Gap: when a window is minimized, incoming messages are (correctly) NOT marked read; but toggling it back open (`toggleMinimizeWindow` flips `isMinimized`→false) does not re-run any effect, so accumulated unread is never cleared. No effect depends on `isMinimized` for markAsRead.

**Why:** minimizedRef guard was added to avoid marking-read while minimized, but the complementary "clear on unminimize" half was omitted — same shape as [[pattern-chat-unread-no-visibilitychange]] on the full ChatClient.

**How to apply:** Fix = effect on `[isMinimized]` that, when `!isMinimized && !document.hidden`, calls markAsRead(convId) + zeroes that conv's unreadCount. Then the unconditional mount markAsRead can be dropped.

Also in same file: `typingTimers` (Map of setTimeout) is never cleared on unmount — closing a mini window leaks pending 4s typing timers that setState on an unmounted component. Add a cleanup effect clearing all timers.
