---
name: pattern-chat-delete-optimistic-no-revert
description: MessageArea.handleDelete optimistically filters msg out of localMsgs but on server failure only toasts, never re-inserts; message vanishes despite failed delete
metadata:
  type: project
---

MessageArea.tsx handleDelete removes the message from `localMsgs` immediately,
then on `!result.ok` only calls `toast.error` with a comment "Revert: refetch
would be complex, just show error". The message stays gone client-side even
though the server delete failed → user believes it was deleted.

Contrast: saveEdit captures `origContent` before the optimistic update and
reverts on failure (correct pattern). handleDelete should snapshot the removed
message (and its index) and splice it back on failure.

**Why:** deleteMessage can legitimately fail (not own message after a stale
client, network error) — silent success is misleading and diverges from the
edit path's own revert discipline.

**How to apply:** 🟡. Fix = capture `const removed = localMsgs.find(...); const
idx = localMsgs.findIndex(...)` before filtering, and on failure re-insert at
idx. Note: even the reverted local state can drift from SSE-driven order, but
re-inserting is strictly better than leaving it deleted.
