---
name: pattern-autherror-message-vs-code
description: catch blocks test err.message.includes("FORBIDDEN") but AuthError puts FORBIDDEN in .code, message is Mongolian text — check never matches
metadata:
  type: project
---

`AuthError` (src/lib/rbac/index.ts) stores "FORBIDDEN"/"UNAUTHENTICATED" in the `.code` field; the `.message` is Mongolian human text (e.g. "Энэ үйлдлийг гүйцэтгэх эрх байхгүй.").

Several server actions catch with `if (err instanceof Error && err.message.includes("FORBIDDEN"))` — this NEVER matches, so forbidden users fall through to the generic error message instead of "Эрх хүрэлцэхгүй байна." Seen in performance-evaluations.ts initiateEvaluation.

**Why:** requirePermission throws AuthError with code=FORBIDDEN, message=Mongolian. The `.message` string does not contain the word "FORBIDDEN".
**How to apply:** Flag catch blocks that inspect `err.message` for "FORBIDDEN". Correct form is `err instanceof AuthError && err.code === "FORBIDDEN"`. Not a security hole (mutation still blocked before the throw) but wrong user-facing message. Note: meetings.ts sometimes returns `{ error: "FORBIDDEN" }` as a literal — different convention, inconsistent across modules.
