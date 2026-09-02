---
name: pattern-insert-based-idempotency-race
description: Resubmit guard reads attempt.status OUTSIDE the tx — safe when finalize UPDATEs rows, duplicates when finalize INSERTs rows
metadata:
  type: project
---

Submit/finalize actions in this repo share one shape:
read attempt outside the tx → `if (status !== "in_progress") return cached result` →
`db.transaction(...)` writes the result.

The status re-check is **not** repeated inside the transaction, so two concurrent submits
can both pass it. Whether that matters depends on what the tx does:

- `quiz-take.ts submitAttempt` → `finalizeAttempt` only **UPDATEs** pre-existing
  `quiz_attempt_questions` / `quiz_attempts` rows. Racing writers converge on the same
  values → harmless. This is why the pattern was never flagged there.
- `crossword-play.ts submitCrosswordAnswers` → **INSERTs** a fresh `crossword_answers` row
  per placement, and there is no `UNIQUE(attempt_id, placement_id)`. Two racing submits
  duplicate every answer row. The result page dedupes via `Map`, so it is invisible in the
  UI but corrupts any later per-answer analytics.

**Why:** READ COMMITTED + a check that touches no row = no serialization. The quiz version
is accidentally safe, not designed safe, so copying it into an insert-shaped flow breaks.

**How to apply:** when reviewing any new `submit*`/`finalize*` action, ask "does the tx
INSERT or UPDATE?". If it INSERTs, require at least one of:
`UNIQUE` on the natural key, a conditional
`.update(...).where(and(eq(id), eq(status, "in_progress"))).returning()` with a row-count
guard as the first statement in the tx, or the module's usual
`pg_advisory_xact_lock` ([[convention-leave-advisory-lock]]).
Related: [[convention-crossword-module-baseline]], [[pattern-approve-no-recheck]].

**Follow-up gotcha (seen in wordsearch `findWord`, 2026-09-02):** once the in-tx
`SELECT ... FOR UPDATE` + status re-check IS added, the guard usually `return`s early from
the tx callback while the outer action still returns its optimistic success payload
(`{ found: true }`). The race is now data-safe but the CLIENT is told the write happened.
Always propagate the skip out of the tx (`return false` → outer `ok:false` / `found:false`)
so the UI does not diverge from the persisted state.
