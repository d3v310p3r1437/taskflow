---
name: pattern-orphan-status-in-state-machine
description: Status enum declares a value (e.g. meeting target "approved") that no transition ever sets, creating dead/unreachable states and gaps in guards
metadata:
  type: project
---

`meeting_assignment_targets.status` enum is `["assigned","submitted","approved","evaluated"]` with
Mongolian labels for all four. But the Phase 2 flow only ever sets assigned→submitted→evaluated.
Nothing transitions a target INTO "approved" — it is a dead state in code.

**Why:** "approved" was reserved for a planned approve step that was deferred ("approved skipped in
Phase 2"). The enum/labels shipped ahead of the action.

**How to apply:** When reviewing a state machine, list which statuses are actually written vs declared.
A declared-but-never-set status is usually harmless, BUT check the guards: if some code path can still
produce it (e.g. legacy rows, a sibling action) and the guards only handle the "live" statuses, the
orphan status falls through. In meetings Phase 2, evaluateTarget guards `status !== "submitted" &&
status !== "evaluated"` — an "approved" row could never be evaluated, and writeFulfillment only blocks
"evaluated"/"submitted", so an "approved" row would still be editable. Low severity while no path sets
it, but flag the inconsistency.
