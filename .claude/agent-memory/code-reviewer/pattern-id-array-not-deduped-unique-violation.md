---
name: pattern-id-array-not-deduped-unique-violation
description: Client-supplied ID arrays are Zod-validated for shape but never deduped or capped, so a repeated id hits a UNIQUE constraint on the fan-out insert and surfaces as a generic error
metadata:
  type: project
---

Actions that take a `xxxIds: z.array(z.string().uuid()).min(n)` and fan it out into
one child row per id do NOT dedupe the array. A repeated id produces two child rows with
the same (parentId, xxxId), violates the UNIQUE index, rolls the whole transaction back,
and the outer `catch {}` reports a generic "алдаа гарлаа" with no clue what went wrong.

The same schemas also have no upper bound on array length, so a large selection can make
an O(n × gridCells × wordLen) or N-row-insert action run for a very long time inside a
server action.

Seen in: `crosswordFormSchema.questionIds` → `createCrossword` (UNIQUE(crosswordId,
questionId); the duplicate is additionally re-emitted by the generator as a
REASON_DUPLICATE skip row, guaranteeing the collision). Related shape in the quiz/review
target-id lists.

**Why:** the UI picker filters already-selected items so duplicates never occur in practice
— the gap only shows on a direct server-action call. It is an input-validation and
error-quality bug, not a security hole.

**How to apply:** when reviewing a new action that accepts an id array, check for
(a) `.refine(ids => new Set(ids).size === ids.length, ...)` or a server-side
`[...new Set(ids)]`, and (b) a `.max(...)` cap. Also check that any `Math.max(...arr)` /
spread over a derived candidate list cannot blow the argument limit.
Relates to [[convention-crossword-module-baseline]] and
[[pattern-server-action-no-zod-validate]].
