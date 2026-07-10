---
name: pattern-minichat-window-eviction-state
description: MiniChatWindow multi-window (openWindows) eviction drops mount markAsRead + reveals older window without re-marking read
metadata:
  type: project
---

ChatProvider openChatWindow evicts oldest via `next.slice(next.length - MAX_WINDOWS)` (MAX_WINDOWS=3). Bring-to-front works (filter+append). minimizedWindows orphan-cleanup useEffect on [openWindows] correctly deletes evicted ids.

**Why:** MiniChatWindow markAsRead fires on mount (keyed [conversationId]) and on un-minimize [isMinimized] and on visibilitychange. But when window B evicts window A and later A is re-opened, A remounts → markAsRead re-fires (fine). Real gap: evicting a window that had unread does NOT lose data (unread lives in conversations state, not window). Eviction is state-clean.

**How to apply:** When reviewing openWindows changes, the eviction math and orphan-cleanup are correct — do not flag. The positioning math `rightOffset = 16 + (total-1-index)*(WIDTH+GAP)` matches "newest=rightmost" ordering (last array element index=total-1 → offset 16). Consistent. See [[pattern-chat-global-provider-seed-race]].
