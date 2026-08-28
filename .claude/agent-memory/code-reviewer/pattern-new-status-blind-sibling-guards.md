---
name: pattern-new-status-blind-sibling-guards
description: Adding a status to an existing enum leaves sibling guards written as `status === "published"` blind to the new value — closed/new state silently passes delete/regenerate/publish checks
metadata:
  type: project
---

When a new value is added to a status enum (crossword: `draft|published` → `draft|published|closed`),
every OTHER action in the same file keeps its guard written as an equality against the OLD value and
therefore treats the new status as "safe".

Concrete (src/server/actions/crossword.ts):
- `deleteCrossword` / `regenerateCrossword` guard `if (cw.status === "published") return error` — intent
  was "only draft", so `closed` silently passes and the row is deleted / rewritten.
- `publishCrossword` / `unpublishCrossword` have NO status guard at all → `closed → published` (re-notifies
  the whole audience) and `closed → draft` are reachable by calling the action directly, bypassing the new
  `reopenCrossword` that DOES guard.
- The UI hid the buttons, so the bug is invisible in the browser — server-side is the only real guard.

**Why:** guards are written as positive equality (`=== oldStatus`) instead of the allowed-set
(`!== "draft"` / `inArray(allowed)`), so widening the enum quietly widens what each guard permits.

**How to apply:** whenever a diff adds a value to a `*_STATUS` const, grep the whole module for
`status ===` / `status !==` and re-check EACH one against the new 3-way matrix. Prefer allow-lists
(`if (cw.status !== "draft") return error`) over deny-by-equality. Also check the conditional UPDATE
`.where()` — close/reopen read-then-write without a status condition in the WHERE (harmless, idempotent
target, but the pattern is worth calling out). Related: [[pattern-orphan-status-in-state-machine]].
