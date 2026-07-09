---
name: pattern-chat-actions-no-onleave-gate
description: chat.ts server actions gate on session+org+membership only, never profileStatus; on_leave restriction is layout-only (guarded/chat redirect), bypassable by direct action call
metadata:
  type: project
---

Every action in `server/actions/chat.ts` (sendMessage, getMessages, editMessage, toggleReaction, etc.) checks `requireSession()` + org isolation + conversation membership — but NEVER checks `profileStatus`/on_leave. The only on_leave gate is `(guarded)/chat` layout redirecting on_leave non-management users to `/my-profile`. Layout gates page render, not server actions: a direct action call (or an open tab when status flips to on_leave) is not blocked. Also `FloatingChatIcon` + Header chat link render regardless of `restrictedMode`, so the icon is visible to on_leave users (sidebar `/chat` nav has no permission key but is hidden because restrictedMode collapses sidebar to /my-profile only).

**Why:** chat is a new module; the on_leave policy for chat was never decided. Same shape as [[pattern-leave-guard-on-leave-only]] (layout-only, actions ungated).

**How to apply:** Before flagging as a hard bug, confirm the product intent — should on_leave users chat? If not, add a shared profileStatus guard to chat actions and hide the icon under restrictedMode. If yes, document that chat is intentionally exempt.
