---
name: pattern-chat-emoji-picker-no-outside-click
description: MiniChatWindow reaction/emoji popovers have no outside-click close; reaction popover only closes on message mouseLeave
metadata:
  type: project
---

MiniChatWindow emojiOpen (input emoji picker) and reactionMsgId (per-message reaction picker) popovers have no document-level outside-click listener. emojiOpen only toggles via its own button or Escape (Escape handler only runs when textarea focused). reactionMsgId closes on the message row's onMouseLeave, not on outside click.

**Why:** UX inconsistency vs CellPopover/emoji-picker in full chat page which use smart-position + outside close. Minor; not a security/leak issue.

**How to apply:** 🔵 suggestion-tier only. Flag as polish, not a bug. See [[pattern-minichat-unminimize-no-markread]].
