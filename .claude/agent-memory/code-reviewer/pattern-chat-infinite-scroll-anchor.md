---
name: pattern-chat-infinite-scroll-anchor
description: chat loadMore scroll-anchor timing differs between ChatClient/MessageArea (anchor set in onScroll) and MiniChatWindow (anchor set in doLoadMore); SSE append fights anchor differently in each
metadata:
  type: project
---

Chat infinite-scroll (older messages, prepend) uses a scrollHeight anchor to keep position after prepend. Two implementations diverge:

- **MessageArea.tsx** (full /chat): `anchorScrollHeight.current = el.scrollHeight` is set INSIDE `handleScrollArea` (onScroll, line ~304) BEFORE calling `onLoadMore()`. Anchor is consumed in `useEffect([localMsgs])`. There is an extra hop: parent setMessages → messages prop → `useEffect([messages])` copies to localMsgs → `useEffect([localMsgs])` restores anchor. The `useEffect([messages])` sets `shouldScrollBottom.current=true` ONLY when anchor is null, so a loadMore prepend does not trigger scroll-to-bottom.
- **MiniChatWindow.tsx** (mini): anchor set INSIDE `doLoadMore` (line ~162), and auto-scroll `useEffect([messages])` (line ~147) does `el.scrollTop = el.scrollHeight` (force-bottom) whenever anchor is null. No localMsgs intermediary — renders `messages` directly.

**Why the anchor-null guard matters:** `handleScrollArea` guards `anchorScrollHeight.current === null` to prevent double-firing loadMore. Both files have this guard.

**Known behaviour gaps found in review (not necessarily bugs):**
- MessageArea: SSE `new_message` arriving *during* an in-flight loadMore (anchor non-null) → `useEffect([messages])` sees anchor non-null → skips scroll-to-bottom, then `useEffect([localMsgs])` runs the anchor branch: `scrollTop += scrollHeight - anchor`. Since an append also grew scrollHeight, the delta includes both the prepended page AND the appended message, so position is still preserved relative to old top (correct-ish), but the new SSE message is silently not scrolled into view. Minor.
- MiniChatWindow uses `[messages]` for BOTH prepend-anchor and force-bottom in one effect; an SSE append while anchor is armed (set in doLoadMore, before await resolves) would take the anchor branch and NOT force-bottom — acceptable.

**How to apply:** When reviewing chat scroll changes, check that (1) anchor is set before the async loadMore and cleared exactly once in the post-update effect, (2) the double-fire guard `anchor===null` is present in onScroll, (3) SSE append path and loadMore prepend path don't both write scrollTop in the same tick. See [[pattern-chat-loadmore-no-cancel-flag]] and [[pattern-chat-loadmore-cursor-empty-batch]].
