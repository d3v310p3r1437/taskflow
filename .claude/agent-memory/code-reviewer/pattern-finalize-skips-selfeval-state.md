---
name: pattern-finalize-skips-selfeval-state
description: perf-eval finalizeEvaluation sets status=completed from ANY prior status (including initiated); state machine self_evaluated step can be skipped, no precondition guard
metadata:
  type: project
---

perf-eval status machine is `initiated → self_evaluated → completed`. `finalizeEvaluation` has NO status precondition — it sets `status=completed` regardless of current status, so a manager can finalize before the employee self-evaluates (skips `self_evaluated`).

UPDATE (reviewed 2026-07-07): `submitSelfEvaluation` now guards ONLY on `status === "completed"` (rejects), and allows initiated/self_evaluated to write/re-edit (`newStatus = status==='initiated' ? 'self_evaluated' : status`). So the earlier "finalize-first permanently locks out self-eval" claim is NO LONGER TRUE — but a subtler issue remains: once completed, employee can't self-evaluate at all, so finalize-first still means the self-score may never be captured. Also self-eval remains editable while status is self_evaluated (intentional re-edit).

**Why:** By design managers may not block on the employee. Asymmetry: finalize-first → self-score stays null forever (employee locked out post-completion), which skews dashboard avgSelf / gap.

**How to apply:** Flag finalize-without-self-eval as a MEDIUM product-decision edge case, not a hard bug. If self-eval must precede finalize, add `status === 'self_evaluated'` precondition to finalizeEvaluation. Companion to [[pattern-orphan-status-in-state-machine]], [[pattern-selfeval-avg-non-comparable]].
