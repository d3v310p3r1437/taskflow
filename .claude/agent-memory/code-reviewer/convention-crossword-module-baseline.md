---
name: convention-crossword-module-baseline
description: Crossword (Үгийн сүлжээ) Үе 1 bank + Үе 2 grid-gen + Үе 3 play/attempt baseline — what is verified-safe (do NOT re-flag) and what stays open
metadata:
  type: convention
---

"Үгийн сүлжээ" = crossword module. Files:
src/db/schema/crossword.ts, src/lib/crossword/{normalize,import-parse,generate}.ts,
src/lib/validators/crossword.ts, src/server/actions/crossword-{questions,import}.ts +
src/server/actions/crossword.ts, src/app/(app)/(guarded)/crossword/{bank,manage}/**.
Built as a near-copy of the quiz bank — see [[convention-quiz-excel-import-baseline]].

## Үе 1 — question bank (CRUD + Excel import)

**Verified secure — do NOT re-flag:**
- orgId always from `getSessionOrgId()`; every select/insert/update/delete filters
  `organizationId`. No client orgId param anywhere.
- `crossword:manage` on every action + on the template GET route. Үе 2 deliberately
  reuses the SAME permission key — no new key was added.
- `answer_normalized` is ALWAYS recomputed server-side (`validateAnswer` in create/update,
  `parseRow` in import). Zod object strips unknown keys, so a client-sent `answerNormalized`
  cannot reach the insert. Cyrillic-only regex cannot be bypassed on any write path.
- Import: magic-byte sniff, 10MB cap, 500-row cap on BOTH preview and commit; commit
  re-reads+re-parses the file server-side.
- Import always writes `categoryId: null` by design; parser has NO category column
  (explicit user requirement).
- Rendering is plain JSX text interpolation — no dangerouslySetInnerHTML, no XSS surface.
- Audit: `crossword_question.{created,updated,toggled,deleted,imported}`, `void writeAuditLog`,
  outside tx, org from session. Matches [[convention-audit-log]].

## Үе 2 — grid generation (crosswords + crossword_placements)

**Deliberate design decisions — do NOT flag as bugs:**
- `crossword_placements` stores a row for EVERY originally-selected question: placed
  (placed=true, row/col/direction/clueNumber set) AND skipped (placed=false, cols null,
  skipReason set). It is the only source for rebuilding the selection on regenerate —
  no third join table. UNIQUE(crosswordId, questionId).
- `regenerateCrossword` = DELETE all placements for the crosswordId, then INSERT fresh,
  same `db.transaction`. Ordering verified correct as written (delete is awaited first).
- Greedy scoring uses CURRENT overlap only, no lookahead — approved simplification.
- Not-found questionId → whole action rejected; inactive questionId → kept as a skipped
  placement row. Both intentional, not silent drops.
- Seed is random per run (`Date.now() ^ Math.random()`), so "Дахин үүсгэх" gives a
  different layout each time — that IS the feature.

**Verified secure — do NOT re-flag:**
- Every action: `requirePermission("crossword:manage")` → `getSessionOrgId()` → org-scoped
  parent lookup before any mutate. No client orgId. `resolveSelection` re-reads the
  questionIds with `AND organizationId = orgId` and rejects any id that does not resolve,
  so cross-tenant questionIds are fail-closed.
- Raw `sql` templates in crossword.ts (`count(*) filter (where ${col} = true)::int`,
  `${col} desc`) interpolate Drizzle column objects only — no user input, no injection.
- `generateCrossword` algorithm: before/after boundary cells, perpendicular-neighbour rule,
  intersection skip, coordinate math (`row + dr*i`), and the clue-numbering pass
  (start points sorted by row,col; shared number for across+down at the same cell)
  all check out. mulberry32 + `>>> 0` handles the negative/int32 seed correctly.
  Collinear word-on-word overlap is blocked by the before/after checks combined with
  longest-first ordering. The `firstDirection === null` branch is unreachable dead code.

**Open / known (as of 2026-08-28):**
- No UNIQUE on (organizationId, answerNormalized); duplicates are warned about but imported.
  Matters more now: the generator drops same-answer questions as REASON_DUPLICATE.
- `questionIds` is not deduped/capped in `crosswordFormSchema` — see
  [[pattern-id-array-not-deduped-unique-violation]] and the perf note there.
- Denormalized `crossword_placements.word` drifts from `crossword_questions.answer`:
  editing an answer after generation makes the rendered grid (uses `word`) disagree with
  the clue list (uses live `answer`). No invalidation/warning on question edit.
- DiD gaps: child/mutate queries scope by crosswordId only, not organizationId
  (regenerate's placement read + delete, publish's count, getCrosswordDetail's placement
  read, and the UPDATE/DELETE in publish/unpublish/delete). All are preceded by an
  org-verified parent lookup, so not exploitable. Same shape as
  [[pattern-feed-media-no-org-guard-on-read]].
- ~~`regenerateCrossword` / `deleteCrossword` are not status-gated~~ RESOLVED — both now
  reject `status === "published"`. BUT `unpublishCrossword` has NO attempt check, so
  publish → play → unpublish → regenerate/delete is still reachable (see Үе 3 below).
- Quiz `deleteCategory` does not count crossword rows — see
  [[pattern-shared-parent-delete-guard-blind-to-new-child]].
## Үе 3 — play (crossword_attempts + crossword_answers, src/server/actions/crossword-play.ts)

**Verified secure — do NOT re-flag:**
- Answer letters NEVER leak while in_progress: `PlayPlacement` carries only
  `length` (via SQL `length(word)`), no `word`. Result page requires
  `status === "submitted"`. Grid/clue client components confirmed clean.
- Scoring/compare always uses the `crosswordPlacements.word` snapshot, never the live
  `crosswordQuestions.answer/answerNormalized` — immune to the Үе 2 word-drift issue.
- `requireSession()` (not requirePermission) by design — any org employee may play; every
  attempt/answer read+write additionally checks `attempt.userId === session.user.id`.
- Advisory lock in `startCrosswordAttempt` is byte-identical to quiz-take/quiz-practice
  (`hashtext(id + ":" + userId)::bigint`, acquired BEFORE the existing-attempt SELECT,
  inside `db.transaction`) — race-free, UNIQUE(crossword_id,user_id) cannot be violated.
- `submitCrosswordAnswers` deliberately does NOT re-check `crosswords.status` — in-flight
  players are not punished by an unpublish. Intentional.

**Open / known (as of 2026-08-28):**
- Play routes live OUTSIDE /quiz/** → quiz-taker allowlist dead-end. See
  [[convention-quiz-taker-gate]].
- Resubmit idempotency is read-outside-tx → concurrent submits duplicate crossword_answers.
  See [[pattern-insert-based-idempotency-race]].
- `crossword_answers.placement_id` is ON DELETE **RESTRICT** while attempts/placements
  cascade from `crosswords` → once anyone has played, unpublish+regenerate (and probably
  unpublish+delete) fail with a raw FK error behind a generic Mongolian message.
- `submitCrosswordAnswers` takes raw positional params, no Zod, no array/length cap
  ([[pattern-server-action-no-zod-validate]]); a long `value` overflows varchar(255).
- `/crossword/[id]/play/page.tsx` calls the mutating `startCrosswordAttempt` during RSC
  render (Link prefetch / speculative render can start the clock).
- baseScore/timeBonus are not persisted; the result page RE-computes them from
  `submittedAt - startedAt`, which is later than the `Date.now()` used at submit →
  displayed "base + bonus" can disagree with the stored `score`.
- DiD gaps in getCrosswordAttemptResult: the `crosswords` title lookup and the
  `crosswordAnswers` read have no organizationId filter; the questions LEFT JOIN has no
  org predicate. Parent is org-verified first, so not exploitable.
- `getMyCrosswords` returns EVERY published crossword — no targeting/audience, no
  pagination (unlike quizzes' quiz_targets).
- Palette drift `text-green-600` / `text-amber-600` / `bg-amber-50` instead of the
  `--success` / `--warning` tokens that now exist in globals.css. See [[pattern-status-colors]].
- Bank list filters (page/pageSize/search) not Zod-validated; `getCrosswords` and
  `getCrosswordQuestionsForPicker` have no pagination at all.
- Page guards use inline `try { requirePermission() } catch { redirect("/forbidden") }`
  in /crossword/manage/**, while /crossword/bank uses `getMyPermissions()` + `includes("*")`.
  Two shapes, neither is the documented `guard()` helper.

## Үе 4 — autosave (draft_answers) + closeCrossword auto-finish sweep

`src/lib/crossword/grading.ts` (`gradeCrosswordAnswers`, MAX_SUBMITTED_WORD_LENGTH=255)
is now the single grader shared by `submitCrosswordAnswers` and `closeCrossword`.
`crossword_attempts.draft_answers` (jsonb `{placementId: value}`) is written by
`autosaveCrosswordAnswers` and consumed by the close sweep.

**Verified correct — do NOT re-flag:**
- The tx boundary in `closeCrossword` is right: pre-check SELECT outside; ONE
  `db.transaction` containing the `WHERE status='published'` close-claim + placements
  read + attempts read + the whole per-attempt loop; `writeAuditLog` (void) and
  `revalidatePath` AFTER the tx. Mid-loop throw rolls back the close-claim too — no
  half-swept state.
- The "conditional UPDATE = claim" pattern is race-correct under READ COMMITTED
  (postgres-js default, no isolation override in src/db/index.ts): EvalPlanQual
  re-checks `status` after the blocking writer commits, so exactly one of
  {close sweep, user's own submitCrosswordAnswers} claims an attempt and the loser
  writes no `crossword_answers` rows and does not count. Two concurrent closes:
  the loser gets 0 rows on the crosswords row, returns autoFinishedCount 0, commits empty.
- `onConflictDoNothing({target:[attemptId, placementId]})` is belt-and-braces here;
  no reachable path leaves `crossword_answers` rows on an `in_progress` attempt
  (`reopenCrossword` does NOT reset attempts back to in_progress).
- `gradeCrosswordAnswers` is byte-equivalent to the old inline loop in
  `submitCrosswordAnswers` (normalizeAnswer, whole-word-or-0, slice(0,255)).

**Open / known (as of 2026-08-28):**
- Sweep grades `draftAnswers ?? {}` as all-wrong → score 0, permanent
  (UNIQUE(crossword_id,user_id) blocks a retry, `reopenCrossword` does not
  un-submit). Bites every attempt that predates the column and every user whose
  debounced autosave never fired — see [[pattern-debounce-autosave-no-maxwait]].
- `startCrosswordAttempt` reads `crosswords.status` OUTSIDE its advisory-lock tx →
  an attempt started during the close commit lands `in_progress` on a closed
  crossword and can never be swept again (re-close is rejected by the status guard).
- Sweep is per-row UPDATE+INSERT in a serial loop holding the crosswords row lock,
  unbounded attempt count — see [[pattern-batch-read-serial-write]]. Concurrent
  player submits block behind it.
- `submittedAt` = close time for auto-finished attempts, which skews
  crossword-report AVG_TIME/AVG_SCORE; no `auto_finished` flag distinguishes them,
  and the player gets no notification of the auto-finish.
