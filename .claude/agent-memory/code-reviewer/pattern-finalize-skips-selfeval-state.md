---
name: pattern-finalize-skips-selfeval-state
description: perf-eval finalizeEvaluation sets status=completed from ANY prior status (including initiated); state machine self_evaluated step can be skipped, no precondition guard
metadata:
  type: project
---

perf-eval status machine is `initiated → self_evaluated → completed`. `finalizeEvaluation` has NO status precondition — it sets `status=completed` regardless of current status, so a manager can finalize before the employee self-evaluates (skips `self_evaluated`). `submitSelfEvaluation` DOES guard (`status must be "initiated"`), so once completed the employee can no longer self-evaluate.

**Why:** By design managers may not want to block on the employee. But the asymmetry means: finalize-first permanently locks out self-eval (self-eval requires status===initiated).

**How to apply:** Flag as edge case, not hard bug, unless product says self-eval must precede finalize. If finalize should require self_evaluated, add a status guard. Companion to [[pattern-orphan-status-in-state-machine]].
