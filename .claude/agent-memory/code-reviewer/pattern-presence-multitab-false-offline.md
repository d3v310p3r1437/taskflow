---
name: pattern-presence-multitab-false-offline
description: SSE presence emits offline on ANY tab close even if same user still connected via another tab; emitter drops user from store only when last ctrl gone but broadcast fires unconditionally on cancel()
metadata:
  type: project
---

chat-emitter stores one Entry per userId with a Set of controllers (multi-tab safe for delivery). But stream route `cancel()` ALWAYS emits `presence_changed: offline` for the user, regardless of whether other controllers remain in the Set.

**Why:** unsubscribe() only deletes the store entry when `ctrls.size === 0`, but the offline broadcast in cancel() is not gated on that. Two tabs → close one → everyone sees that user go offline even though they are still connected.

**How to apply:** Fix = have unsubscribe return whether the user is now fully gone, and only `emitToOrg(...offline)` when it returns true. Same class: online is emitted on every new connection (redundant but harmless). presence_update snapshot correctly includes self (subscribe happens before getOnlineUserIds) — that is intended.
