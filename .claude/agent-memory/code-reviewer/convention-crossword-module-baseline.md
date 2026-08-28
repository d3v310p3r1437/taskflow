---
name: convention-crossword-module-baseline
description: Crossword (Үгийн сүлжээ) Үе 1 question-bank + Үе 2 grid-generation baseline — what is verified-safe (do NOT re-flag) and what stays open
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
- `regenerateCrossword` / `deleteCrossword` are not status-gated — a published crossword's
  grid can be silently reshuffled or removed. Harmless in Үе 2 (no play data yet); becomes
  a real problem once a play/attempt table exists.
- Quiz `deleteCategory` does not count crossword rows — see
  [[pattern-shared-parent-delete-guard-blind-to-new-child]].
- Palette drift `text-green-600` / `text-amber-600` / `bg-amber-50` instead of the
  `--success` / `--warning` tokens that now exist in globals.css. See [[pattern-status-colors]].
- Bank list filters (page/pageSize/search) not Zod-validated; `getCrosswords` and
  `getCrosswordQuestionsForPicker` have no pagination at all.
- Page guards use inline `try { requirePermission() } catch { redirect("/forbidden") }`
  in /crossword/manage/**, while /crossword/bank uses `getMyPermissions()` + `includes("*")`.
  Two shapes, neither is the documented `guard()` helper.
