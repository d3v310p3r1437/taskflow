---
name: pattern-aggregate-over-incomplete-set
description: combined/average score divides over ALL rows treating un-evaluated (null) as 0, understating the real figure
metadata:
  type: project
---

Aggregate-score helpers average a metric across the full row set but coerce not-yet-set values to 0, so a partially-completed group shows an artificially low combined number.

Example: `calcAssignmentScore` in src/app/(app)/meetings/[id]/page.tsx sums `(t.score ?? 0)` then divides by `targets.length`. If 1 of 3 targets is evaluated at 90% and 2 are still un-evaluated, "Нэгдсэн оноо" displays 30%, not 90%.

**Why:** Reviewer flagged this as a quality/clarity gap, not a correctness bug — the formula is a deliberate-looking choice but reads as "fully evaluated" to the user. Same family as [[pattern-approve-no-recheck]]: logic that operates over an incomplete set without accounting for the incomplete members.

**How to apply:** When reviewing any average/combined/aggregate display, check whether un-set/null members are excluded from the denominator or silently counted as 0. If counted as 0, flag it (🟡 edge-case) and suggest either dividing only over completed rows or showing an "n/m done" qualifier. Confirm whether it is intentional before treating as a bug.
