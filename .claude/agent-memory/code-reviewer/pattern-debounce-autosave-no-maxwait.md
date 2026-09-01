---
name: pattern-debounce-autosave-no-maxwait
description: Autosave useEffect debounce with no maxWait — a continuously typing user never triggers a save, so any server-side feature that reads the saved snapshot sees stale/NULL data
metadata:
  type: convention
---

Recurring shape in TaskFlow play/edit clients:

```ts
useEffect(() => {
  const t = setTimeout(() => autosave(...), DEBOUNCE_MS);
  return () => clearTimeout(t);
}, [values, ...]);
```

This is a pure debounce: every keystroke cancels the pending save. A user who types
with gaps shorter than `DEBOUNCE_MS` **never** autosaves at all. The longer the
debounce (7 s in CrosswordPlayGrid), the more realistic that is.

**Why it matters:** as soon as a SERVER feature grades/consumes the saved snapshot
(e.g. `closeCrossword` auto-finishing `crossword_attempts.draft_answers`), "no save
happened" is indistinguishable from "the user wrote nothing" → the user is scored 0.
Rows created before the feature shipped are NULL for the same reason.

**How to apply when reviewing:**
- Any debounced autosave that a server action later *reads as truth* needs a maxWait
  (force-save every N s regardless of typing) and/or a flush on blur/visibilitychange/unload.
- The server side must distinguish `null`/absent snapshot from `{}` and fail SAFE
  (skip / leave in_progress), never grade absence as all-wrong.

Related: [[convention-crossword-module-baseline]].
