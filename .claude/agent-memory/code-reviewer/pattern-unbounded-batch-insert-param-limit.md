---
name: pattern-unbounded-batch-insert-param-limit
description: "Serial loop → one big batch" refactors can blow Postgres' 65535 bind-parameter ceiling; row count must be chunked when it scales with users × items
metadata:
  type: convention
---

Recurring refactor in TaskFlow: a per-row `UPDATE`/`INSERT` loop gets collapsed into a single
`insert(...).values([...])` or `UPDATE ... FROM (VALUES ...)`. This is the right direction (see
[[pattern-batch-read-serial-write]]), but the Postgres wire protocol caps a statement at **65535
bind parameters** (int16). Exceeding it throws and — because these refactors usually also wrap
everything in one tx — rolls the whole operation back with a generic error.

Budget = `rows × columns`. Anything whose row count is `users × items` needs chunking.

Instance found 2026-08-28: `closeCrossword` (src/server/actions/crossword.ts) inserts
`crossword_answers` for every auto-finished attempt in ONE statement — 5 columns × (in-progress
players × placed words). ~200 players × 90 words = 18 000 rows = 90 000 params → over the ceiling.

**How to apply:** when a batch statement's row count is a product of two user-driven numbers, ask for
a chunk loop (e.g. slices of 1000 rows) inside the same tx. Single-product batches (one row per
user) are fine. Related: [[convention-crossword-close-expiry]].
