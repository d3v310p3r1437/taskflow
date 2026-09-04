---
name: convention-wordsearch-module-baseline
description: Word Search (Үг олдог) Үе 1 word-bank + Үе 2 grid-gen + Үе 3 play/score baseline — deliberate deviations from crossword, what is verified-safe (do NOT re-flag) and what stays open
metadata:
  type: convention
---

"Үг олдог" = word search module. Үе 1 = word bank only (no grid/placement table yet).
Files: src/db/schema/wordsearch.ts, src/lib/wordsearch/{normalize,import-parse}.ts,
src/lib/validators/wordsearch.ts, src/server/actions/wordsearch-{words,import}.ts,
src/app/api/wordsearch/import-template/route.ts,
src/app/(app)/(guarded)/wordsearch/bank/**.
Built as a near-copy of the crossword bank — see [[convention-crossword-module-baseline]].

**Deliberate design decisions — do NOT flag as bugs:**
- `wordsearch_words.category` is free-text varchar(100), NOT an FK to quiz_categories
  (a category must be able to hold both mn and en words). `getWordSearchCategories`
  = SELECT DISTINCT for autocomplete/filter.
- `deleteWord` is a plain hard delete with no 23503 catch — nothing references the table
  yet (crossword needed the catch because crossword_placements FKs its questions).
- Migration is db:push only — see [[pattern-missing-drizzle-migration]].

**Verified secure — do NOT re-flag:**
- orgId always from `getSessionOrgId()`; every select/insert/update/delete filters
  `organizationId`; no client orgId param. `requirePermission("wordsearch:manage")` on
  every action AND on the template GET route AND on the page (getMyPermissions + "*").
- `word_normalized` is always recomputed server-side (`validateWord` on create/update,
  `parseRow` on import); Zod strips unknown keys so a client-sent normalized value
  cannot reach the insert.
- Language-dependent alphabet regexes are correct: `/^[А-ЯЁӨҮа-яёөү\s-]+$/` (mn) and
  `/^[A-Za-z\s-]+$/` (en); Ё/Ө/Ү are outside А-Я so their explicit inclusion is required
  and present. normalizeWord strips to uppercase letters only → never lengthens past
  varchar(255).
- `dupKey(category, language, wordNormalized)` joins with a plain space and category is
  free-text WITH spaces, but a collision is impossible because normalized words contain
  no spaces and language ∈ {mn,en} — parse from the right is unambiguous. Do NOT flag.
- Import mirrors crossword byte-for-byte: magic-byte sniff, 10MB + 500-row caps on BOTH
  preview and commit, commit re-reads/re-parses the file, exceljs template uses guardCell
  formula-injection guard, `db.transaction` on commit, `void writeAuditLog` outside tx.
- Permission key registered in all 3 registries (src/lib/default-roles.ts, scripts/seed.ts
  PERM_DEFS + org-admin list, scripts/backfill-permissions.ts) + sidebar item declares
  `permission`. Seed stays idempotent. `npx tsc --noEmit` clean.

**Round-2 fixes verified correct (2026-09-02) — do NOT re-flag:**
- `unique("wordsearch_words_org_cat_lang_word_uniq")` on (organizationId, category,
  language, wordNormalized). The import's `.onConflictDoNothing({ target: [...4 cols] })`
  column list matches the constraint exactly and uses the house drizzle-0.45 pattern
  (same shape as crossword-play.ts / crossword.ts). Intra-file duplicates in the single
  500-row batch INSERT are safe: PG's "cannot affect row a second time" (21000) is a
  DO UPDATE-only restriction — DO NOTHING skips the second speculative tuple silently,
  and `.returning()` counts only rows that really landed.
- `isUniqueViolation(err) → err.code === "23505"` is wrapped narrowly around only the
  INSERT / UPDATE statement, and `wordsearch_words` has exactly one unique index besides
  the uuid PK, so it cannot mislabel a foreign constraint. postgres-js exposes `.code`
  un-wrapped (same as leave-rules.ts:467). AuthError.code ∈ {UNAUTHENTICATED,FORBIDDEN},
  so it can never be mistaken for 23505 and still reaches the outer rethrow.
- `wordFiltersSchema` (page≥1, pageSize 1–100, category/search max-len) is applied in the
  only entry point, `getWordSearchWords`; the client sends `undefined` (not `""`) for
  cleared selects, so the `z.enum` language filter never sees an empty string.
- `normalizeWordSearchLanguage()` replaces the blind cast; `router.refresh()` added after
  create/update/import; AuthError rethrown in every catch in wordsearch-words.ts.

**Open / known (as of 2026-09-02, post round-2):**
- `canonicalizeCategory` runs AFTER `wordFormSchema.safeParse`, so a whitespace-only
  category passes `min(1)` and is stored as `""` →
  [[pattern-freetext-key-no-canonicalization]] (follow-up gotcha section).
- ImportWordsDialog's duplicate warnings still say "(оруулна)" / "will be inserted" and
  the commit button promises `validCount` rows — stale copy now that onConflictDoNothing
  actually skips them. General shape: a dedup fix changes write semantics but the
  preview/warning copy written for the old behaviour is left behind.
- `wordsearch_words_org_cat_idx` (organization_id, category) is now a strict prefix of the
  new unique index → redundant, droppable before the first db:push.
- db:push will fail to create the unique index if any org already has duplicate
  (category, language, word_normalized) test rows — dedup first.
- `WordFormDialog`'s `onOpenChange(false)` fires `applyFilters()` + `router.refresh()` on
  Cancel/X too, not just on a successful save (two wasted round-trips).

## Үе 2 — grid generation (wordsearch_puzzles + wordsearch_placements), reviewed 2026-09-02

Files: src/lib/wordsearch/{generate.ts,generate.test.ts,status.ts},
src/server/actions/wordsearch.ts, src/app/(app)/(guarded)/wordsearch/manage/**.
Near-copy of crossword Үе 2 — see [[convention-crossword-module-baseline]].

**Deliberate design decisions — do NOT flag as bugs:**
- `regeneratePuzzle` reuses the ORIGINAL word set read back from `wordsearch_placements.word`
  (snapshot) instead of re-sampling the bank like `regenerateCrossword` does. Stated intent:
  stable regeneration of the same word list, only the layout changes.
- No new permission key: reuses `wordsearch:manage` (same as crossword Үе 2 reusing
  `crossword:manage`). Sidebar item declares it.
- `canPlaceWord` is deliberately weaker than crossword's: no adjacency/perpendicular rule, no
  intersection requirement — only bounds + matching-letter overlap. Parallel touching words are
  legal in a word search.
- Grid is ALWAYS fully filled (`grid_letters` jsonb NOT NULL) — fillers from an mn/en alphabet.

**Verified secure/correct — do NOT re-flag:**
- Org isolation is stronger than crossword's: EVERY placement read/delete/count also filters
  `organizationId`, and no action takes a client wordId/orgId at all (word ids come only from an
  org-scoped bank query or from org-scoped placements). No [[convention-org-isolation-fk]] gap.
- `requirePermission("wordsearch:manage")` + `getSessionOrgId()` in all 7 actions, org-verified
  parent lookup before every mutate, `AuthError` rethrown in every catch.
- create/regenerate multi-step writes are inside `db.transaction`; regenerate's DELETE is awaited
  BEFORE the INSERT, so UNIQUE(puzzle_id, word_id) cannot be violated. Audit `void writeAuditLog`
  outside the tx, org from session, `wordsearch_puzzle.{created,regenerated,published,unpublished,deleted}`.
- SVG preview renders letters as JSX children of `<text>` — React-escaped, no
  dangerouslySetInnerHTML anywhere. Not an XSS surface.
- `canPlaceWord` bounds math and the per-direction rowMin/rowMax/colMin/colMax start-cell window
  are correct (no out-of-grid start is ever sampled; canPlaceWord re-checks anyway).
- Design tokens used throughout (`bg-warning/10`, `text-success`), no palette/HSL drift.
- `npx tsc --noEmit` clean; `vitest run src/lib/wordsearch/generate.test.ts` 16/16 pass in ~1s.

**Open / known (as of 2026-09-02):**
- The stale-word banner in PuzzleDetailClient ("Шинэчлэхийн тулд 'Дахин үүсгэх' дарна уу") was
  copied verbatim from crossword, where regenerate re-queries the bank. With the snapshot-reuse
  divergence above, regenerate can NEVER clear `isStale` → the advice is wrong and there is no
  recovery path short of delete+recreate. Fix: re-read current `wordNormalized` for the SAME
  wordIds (keeps the word set stable AND refreshes the text).
- `deleteWord` still has no 23503 catch, now that placements RESTRICT it — see
  [[pattern-shared-parent-delete-guard-blind-to-new-child]].
- id params (`regenerate/publish/unpublish/delete/getPuzzleDetail`) are raw strings, no uuid Zod —
  [[pattern-route-param-uuid-not-validated]]. Same as crossword.
- `"closed"` is declared in WORDSEARCH_STATUS with label+variant but NO action ever sets it, and
  if it were set the puzzle would be stuck (unpublish needs `published`, delete/regenerate need
  `draft`; no `reopen`) — [[pattern-orphan-status-in-state-machine]].
- The "8 чиглэл" unit test builds 20 words that are all the literal string `"AB"`, so 19 are
  deduped away — it really tests 40 single-word runs, not "many short words".
- No targeting/audience table and no notify on publish (crossword has crossword_targets +
  notify); `getPuzzles` has no pagination; createPuzzle loads the whole matching bank to shuffle
  in JS. All fine at current scale, revisit in Үе 3 (play/attempts).
- Bank words duplicated across categories are counted by the `available.length < wordCount`
  pre-check but then dropped as REASON_DUPLICATE → user can get fewer words than requested.

## Үе 3 — registration / play / score (reviewed 2026-09-02)

Files: src/lib/wordsearch/{phase,grading,scoring,leaderboard,colors}.ts,
src/server/actions/wordsearch-play.ts, wordsearch-report.ts, wordsearch.ts (start/close/reopen),
src/app/(app)/(guarded)/wordsearch/{[id]/play,attempts/[id],report}/**,
quiz/_components/MyWordSearchList.tsx. Straight port of crossword Үе 3–5 — see
[[convention-crossword-close-expiry]]; the three crossword race rounds' lessons ARE applied.

**Race/concurrency verified correct — do NOT re-litigate:**
- `startWordSearchAttempt`: advisory `pg_advisory_xact_lock(hashtext(puzzleId+":"+userId))` +
  in-tx re-select + raw `SELECT ... FROM wordsearch_puzzles ... FOR UPDATE`. `closeWordSearch`'s
  conditional `UPDATE wordsearch_puzzles ... WHERE status='published'` takes FOR NO KEY UPDATE on
  the same row → real mutual exclusion. Lock order is puzzles → attempts in BOTH writers, no cycle.
- The raw `tx.execute` FOR UPDATE row IS converted with `new Date(...)` before
  `computeWordSearchPhase` (the crossword string-vs-Date silent bug is NOT repeated). `txNow`/`now`
  are re-taken AFTER the lock/claim so a long lock wait cannot stale the phase or elapsedSeconds.
- `closeWordSearch`'s `UPDATE ... FROM (VALUES ...)` uses `sql.join` with `${r.attemptId}::uuid` /
  `${r.score}::int` bind params — parameterised, byte-identical shape to closeCrossword. 2 params/row
  so the 65535 ceiling is unreachable; `WHERE ... status='in_progress'` is the per-row claim.
- Anti-cheat: `getWordSearchPlayGrid` returns ONLY `{placementId, word}` + the (already visible)
  full letter matrix — never startRow/startCol/dr/dc. `findWord` ignores any client placementId and
  derives the match server-side from the drawn coords via `computeSelectionMatch`. Coordinates are
  revealed only by `getWordSearchAttemptResult`, which requires status='submitted'.
- `findWord` idempotency: `onConflictDoNothing` on UNIQUE(attempt_id, placement_id) + `+1` only when
  `inserted.length > 0`. Re-drawing a found word cannot double-count.
- Org isolation: every attempt/participant/placement/puzzle query filters `organizationId` from the
  session; leaderboard/report join `users` ON `users.organization_id = orgId`. The only DiD gaps are
  child-table reads already reached via an org-verified parent (found_words by attemptId, the
  post-claim score re-select in submit).
- `wordsearchHasAttempts` guard on regenerate/delete closes the
  [[pattern-shared-parent-delete-guard-blind-to-new-child]] hole that found_words RESTRICT opened.

**Үе 3 round-2 fixes VERIFIED correct (2026-09-02) — do NOT re-flag:**
- `isQuizTakerAllowedPath` now has `WORDSEARCH_PLAY_PATH_RE` + `WORDSEARCH_ATTEMPT_PATH_RE`
  (same narrow shape as crossword; /wordsearch/manage + /bank stay blocked) — see
  [[convention-quiz-taker-gate]].
- `findWord` opens a tx, `SELECT status ... FOR UPDATE` on the ONE attempts row, re-checks
  `in_progress`, then INSERT+`+1`. `submitWordSearchAttempt` reads found/total/startedAt INSIDE
  the same FOR UPDATE tx (claim-then-compute). Deadlock analysis: findWord/submit lock ONLY
  wordsearch_attempts; close locks puzzles→attempts; start locks advisory→puzzles→attempts;
  regenerate/delete touch placements but are pre-blocked by `wordsearchHasAttempts` → no cycle.
- `getWordSearchPlayGrid` returns `foundWords[{placementId,word,startRow,startCol,dr,dc}]` built
  ONLY from `wordsearch_found_words` rows of that attempt; `words[]` stays `{placementId,word}`.
  Coordinates of an UNfound word are still never sent — anti-cheat core intact. Client rebuilds
  cell colours with `cellsAlongPath(start, start+dr*(len-1), …)` — correct.
- AuthError rethrown in closeWordSearch / reopenWordSearch / startWordSearchPlay /
  getWordSearchReport / getWordSearchLeaderboard.
- `isValidUuid` moved to src/lib/wordsearch/util.ts, imported by all 3 action files (no duplicate
  local copy), applied in every public action; findWord uses `z.string().uuid()` in its schema.
- sidebar /wordsearch/report added; `unpublishPuzzle` guarded by `wordsearchHasAttempts`;
  play page redirects a finished attempt to /wordsearch/attempts/[id]; miss-flash uses
  `missTimerRef` + unmount-cleanup useEffect (no stale timer).

**Open (as of 2026-09-02, post round-2):**
- 🟡→🔵 `findWord` (wordsearch-play.ts ~line 525-544): when the in-tx FOR UPDATE guard sees a
  non-`in_progress` status it `return`s from the tx callback, but the action still returns
  `{ found: true, placementId, word }` → the grid paints the word green while nothing was
  persisted. Propagate the skip out of the tx. See the follow-up gotcha in
  [[pattern-insert-based-idempotency-race]].
- 🔵 Submit button is still only `disabled={isPending}`, not `|| checking` — harmless now that the
  lock serialises the two txs, but it is what makes the skip above reachable.
- 🔵 `getWordSearchPlayGrid`'s `placementById.get(placementId)!` non-null assertion would throw
  (generic error toast) if a found_words row ever pointed at a `placed=false` placement.
- 🔵 `unpublishPuzzle` / `deletePuzzle` / `regeneratePuzzle` block on ANY attempt (incl. submitted),
  not just in_progress — deliberate, matches crossword.
- 🔵 Reverse-direction drag still never matches (grading requires exact startRow/startCol/dr/dc).

## Үе 4 — targeting / audience (reviewed 2026-09-03)

Files: src/db/schema/wordsearch.ts (`audience_type` col + `wordsearch_targets`),
src/lib/wordsearch/audience.ts, src/lib/validators/wordsearch.ts, wordsearch.ts
(resolveWordSearchTargetUserIds / createPuzzle / getPuzzleDetail / publishPuzzle /
getWordSearchTargetOptions), wordsearch-play.ts (getMyWordSearches / joinWordSearch),
PuzzleForm + AudienceSelector + PuzzleDetailClient.
Line-by-line port of crossword targeting — see [[convention-quiz-audience-dynamic-all]].

**Verified correct — do NOT re-flag:**
- The snapshot-vs-dynamic "all" split is faithful in ALL five paths: getMyWordSearches
  builds `scopedIds = rows.filter(audienceType !== "all")` and never queries targets for
  "all"; isWordSearchAudienceMember returns true immediately for "all"; createPuzzle's
  resolve returns `[]` for "all" so no snapshot row is ever written; getPuzzleDetail's
  targetCount branches "all"=live active users vs snapshot INNER JOIN users isActive
  (inactive excluded in BOTH branches); publishPuzzle notifies via
  getWordSearchAudienceUserIds, the old "all active users" query is gone.
- Org isolation present in every new query (targets always filtered by organizationId;
  resolve* joins users on organizationId+isActive). getWordSearchTargetOptions guards with
  `requirePermission("wordsearch:manage")`. createPuzzle keeps the DiD "audience != all but
  resolved set empty" reject before the tx, targets INSERT is inside the tx.
- `npx tsc --noEmit` clean.

**Open (as of 2026-09-03):**
- 🟡 createPuzzle's `joinAsParticipant` (wordsearch-only, crossword has no such option,
  checkbox defaults TRUE) inserts the creator into wordsearch_participants regardless of
  audience → see [[pattern-copied-gate-misses-local-extra]].
- 🟡 Stale comments in wordsearch-play.ts headers of getMyWordSearches / joinWordSearch
  still claim "Targeting байхгүй … audience шалгалт ЭНД ХЭРЭГГҮЙ" directly above the new
  audience code — exactly the snapshot/dynamic confusion source to keep clean.
- 🔵 publishPuzzle passes the RAW `puzzle.audienceType` to the audience helper while
  join/detail pass `normalizeWordSearchAudienceType(...)`; getMyWordSearches compares raw.
  Unknown column value would be fail-closed in the list, fail-open in join. Inert (only
  writer is a Zod enum), but normalize at every read boundary. Crossword has the same.
- 🔵 audience.ts snapshot branch does NOT filter `users.isActive`, so publish notify reaches
  deactivated employees while targetCount excludes them (counts disagree). Inherited from
  crossword/quiz audience.ts.
- 🔵 `targetIds` cap is 500 here vs 2000 in crosswordFormSchema, and `m.max(n)` renders
  "…тэмдэгт оруулна уу" (characters) for an array-length rule.
- 🔵 `wordsearch_targets_puzzle_user_idx` duplicates the `…_uniq` UNIQUE on the same two
  columns — droppable before the first db:push (same redundancy as crossword_targets).

## Үе 5 — realtime SSE (live leaderboard + participant presence), reviewed 2026-09-04

Files: src/lib/wordsearch-emitter.ts, src/lib/wordsearch/live-leaderboard.ts,
src/app/api/wordsearch/[id]/stream/route.ts, play/_components/{WordSearchLeaderboardPanel,
WordFoundToast}.tsx, WordSearchPlayGrid.tsx, play/page.tsx, manage/[id]/…/PuzzleDetailClient.tsx,
wordsearch-play.ts (findWord/joinWordSearch), wordsearch.ts (removeParticipant),
wordsearch/scoring.ts (par 15→30). Port of [[convention-chat-per-user-emitter-broadcast]]-style
live-quiz emitter — see project-live-quiz-* memories.
NOTE: this work landed inside commit 6805143 ("Mobile: responsive form grids"), NOT its own
commit — `git diff` shows nothing; review from the working tree.

**Verified correct — do NOT re-flag:**
- SSE route auth chain is airtight: session → orgId from `users.organizationId` → puzzle row
  re-read AND(id, organizationId) → then admin (`getMyPermissions()` includes "*" or
  "wordsearch:manage" — key spelled right, wildcard handled) OR a `wordsearch_participants`
  row for (puzzleId, userId). 403 otherwise. The participants lookup omits organizationId but
  puzzleId is already org-verified → DiD-only, identical to the live-quiz route it copies.
- Emitter is puzzleId-keyed with no orgId layer; that is SAFE because org scoping happens at
  the only two doors (the route before `subscribe`, and each org-scoped action before `emit`).
  A cross-tenant subscriber can never be added to the Set, so a broadcast can never leak.
- `findWord`'s `word_found` + `leaderboard` emits sit AFTER `await db.transaction(...)`
  resolves and behind `txResult.newlyFound` → post-commit, no dirty read, no double-count.
  `joinWordSearch` emits only when `.onConflictDoNothing().returning()` returned a row.
- No user-supplied data reaches a query from the SSE payloads; client `EventSource` cleanup
  (`return () => es.close()`) and `WordFoundToastStack`'s three `clearTimeout`s are correct.
- No attempt can exist without a participant row (startWordSearchAttempt pre-checks it and
  removeParticipant is registration-only) → the SSE participant gate never locks out a live
  player. This coupling breaks the moment removeParticipant is allowed in `playing`.
- `WORDSEARCH_PAR_SECONDS_PER_WORD` 15→30: no wordsearch scoring test exists, `parSeconds` is
  never rendered, no stale "15 сек" copy anywhere. Only stored historical scores differ.
- `npx tsc --noEmit` clean.

**Open (as of 2026-09-04):**
- 🔴 findWord's `void (async () => { … })()` leaderboard broadcast has no `.catch` and calls a
  bare `db` query (unlike `notify`, which swallows internally) → unhandled rejection can take
  the whole Node process down. Same shape pre-exists in startWordSearchPlay's notify IIFE
  (the `db.select` there is also unguarded) → [[pattern-void-async-iife-no-catch]].
- 🟡 Leaderboard fan-out: EVERY word found by ANY player runs a full leaderboard query and
  broadcasts the whole N-row array to EVERY connection (incl. admin pages that ignore it).
  200 players × 15 words ≈ 3k queries / 600k messages. Needs a per-puzzle trailing debounce.
- 🟡 `submitWordSearchAttempt` and `closeWordSearch` emit nothing → the last actor's final
  score never reaches other panels.
- 🟡 live-leaderboard tie-break is `startedAt` ASC (earlier start = slower player wins the tie)
  while the final leaderboard uses `elapsedSeconds` ASC → live rank can contradict the result.
- 🟡 `removeParticipant` phase-check → DELETE is a TOCTOU against `startWordSearchPlay`
  (which just moves `registrationClosesAt`): a participant can be deleted microseconds after
  the game starts and can never rejoin (join is blocked in `playing`). Fix = single conditional
  DELETE with an `EXISTS (… registration_closes_at > now())` subquery, mirroring
  closeWordSearch's claim UPDATE. It also omits `revalidatePath("/quiz")` that every sibling has.
- 🟡 `min-w-0` missing on both children of `@3xl:grid-cols-[auto_1fr]` in WordSearchPlayGrid →
  the wide letter grid + the fixed-height multi-column `<ul>` can blow the page out
  horizontally; `overflow-x-auto` alone does not contain a grid item (default min-width:auto).
- 🔵 stream route's keepalive `catch` clears the interval but never `unsubscribe`s → a dead
  controller (and its puzzle Map entry) can leak if `cancel()` never fires. Same in live-quiz.
- 🔵 `gridHeightPx = rows*cell + (rows-1)*2` matches the grid track math exactly but ignores the
  wrapper's `p-3` + border and the `<h2 class="mb-2">` above the list → list ends ~40px short.
- 🔵 emitter/live-leaderboard lack `import "server-only"`; `WordSearchLiveLeaderboardRow` is
  hand-duplicated as `WordSearchLiveRow` in the client panel (drift risk).
- 🔵 client-side `crypto.randomUUID()` (first use in the repo) needs a secure context — silently
  swallowed by the surrounding `catch {}` on plain-HTTP LAN deployments. Both `onmessage`
  handlers use a bare `catch {}` and neither sets `es.onerror` → all failures are silent.
- 🔵 PuzzleDetailClient `useState(puzzle.participants)` never resyncs after `router.refresh()`,
  and `phase` is computed once per render so the "Хасах" button survives registration close
  (server rejects — fail-closed).

## Үе 5 round-2 — SSE landed in commit c285320 + 4 bug fixes (reviewed 2026-09-04)

`git diff` now shows ONLY the 4 late fixes (grading.ts/.test.ts, live-leaderboard.ts,
wordsearch-play.ts, WordFoundToast.tsx, WordSearchResultClient.tsx, attempts/[id]/page.tsx).
The SSE core is in c285320 — read the working tree, not the diff.

**Round-1 open items now CLOSED — do NOT re-flag:**
- findWord non-commit skip now returns `{found:false}`; submit button `disabled={isPending||checking}`;
  `min-w-0` on both `@3xl:grid-cols-[auto_1fr]` children (play AND result page); `es.onerror` set on
  all 3 EventSources; `crypto.randomUUID()` replaced by a `toastIdRef` counter; stream route keepalive
  `catch` now unsubscribes; leaderboard broadcast debounced via `wordsearchEmitter.scheduleBroadcast`
  (catches internally); `submitWordSearchAttempt` + `closeWordSearch` both broadcast and both use
  `void (async…)().catch(…)`; live tie-break moved to `elapsedSeconds`; the duplicated client row type
  is gone (client `import type`s `WordSearchLiveLeaderboardRow`, erased at compile time).
- `removeParticipant` TOCTOU: the single `DELETE … WHERE EXISTS(SELECT 1 FROM wordsearch_puzzles …
  status='published' AND (opens IS NULL OR opens<=now()) AND (closes IS NULL OR closes>now()))`
  SQL is byte-equivalent to `computeWordSearchPhase(...) === "registration"`. Verified line by line.
  The 0-row follow-up SELECT is only for message selection, not authorization.
- SSE route deliberately does NOT filter puzzle `status`, so a submitted player can still stream a
  `closed` puzzle's result page (participants rows are never deleted post-registration). Intentional.
- `computeSelectionMatch` rewritten letter-based (reads gridLetters along the drawn path, compares
  forward OR reversed against `wordsearch_placements.word`). Placement coords are NO LONGER used.
  Verified: no new info leak (grid + word texts were already fully client-side); `createPuzzle`'s
  `seenWords` Set dedups by `wordNormalized` so two placements can never share the same text →
  the "first `words.find` wins" concern is closed; `readPathLetters` bounds guard + `steps =
  Math.max(absRow,absCol)` + straight-line/L guard are all correct; placement.word and gridLetters
  are both normalized uppercase (MN_ALPHABET/EN_ALPHABET fillers are uppercase) so `===` is safe.
  The 6×6 grading.test.ts fixture was recomputed by hand — all 8 assertions are right.
- `WordFoundToastStack` `createPortal(document.body)` + `mounted` guard: correct (React removes the
  portal children on unmount; no manual node created). Fixes the overflow-clip on `app-shell.tsx`.

**Open (as of 2026-09-04, post round-2):**
- 🔴 `computeSelectionMatch` checks `w.word === forward || w.word === reversed` INSIDE one loop, so
  a word whose REVERSE is also a target word steals the match (e.g. "УУЛ"/"ЛУУ", "ТОК"/"КОТ" in the
  same puzzle): dragging over the УУЛ placement returns ЛУУ's id if ЛУУ comes first in
  `placementRows`, and then УУЛ can NEVER be found. Fix = two passes (forward-exact across all words
  first, reversed only as a fallback), ideally also preferring a not-yet-found placement.
  Generalised as [[pattern-content-match-first-hit-wins]].
- 🟡 `live-leaderboard.ts:52` `elapsedSeconds` is a FLOAT (no `Math.round`, unlike leaderboard.ts:49).
  It used to be stripped from the returned row; round-2 exposes it and
  `WordSearchResultClient.formatMinSec` does `sec % 60` → renders "2:3.4560000000000004".
  Fix: `Math.round(...)` in live-leaderboard.
- 🟡 `startWordSearchPlay` (wordsearch.ts ~789) still has a bare `void (async () => {…})()` whose
  `db.select` is unguarded — the LAST remaining [[pattern-void-async-iife-no-catch]] in this module
  (submit/close were fixed this round).
- 🟡 Rank divergence: live sorts `score desc, foundWordsCount desc, elapsed asc` (3 keys) while
  leaderboard.ts/`wordsearch-report.ts` sorts `score desc, elapsed asc` (2 keys) → the result page's
  live panel and the admin report can disagree on tied scores.
- 🟡 `/api/wordsearch/[id]/stream` does not uuid-validate `params.id` → PG 22P02 + 500 —
  [[pattern-route-param-uuid-not-validated]].
- 🔵 Accidental-duplicate finds paint the cells the user DREW, but `getWordSearchPlayGrid.foundWords`
  and the result page paint the OFFICIAL placement → the highlight jumps after reload.
- 🔵 `getWordSearchAttemptLeaderboard`'s section header still says "зөвхөн ӨӨРИЙН ХЭДИЙНЭ ДУУСГАСАН
  … leaderboard" although the content is now live (in_progress+submitted). Inner comment is correct.
- 🔵 `findWord` now does 3 sequential round-trips (attempt → gridLetters → placements) per drag;
  the last two are independent → `Promise.all`. Also `MyWordSearchList.RegistrationCard` opens ONE
  EventSource PER joined registration-phase puzzle on /quiz (HTTP/1.1 6-connection cap), and the
  result page keeps a stream open forever even for a `closed` puzzle where nothing can change.
- 🔵 emitter.ts / live-leaderboard.ts still lack `import "server-only"`; WordFoundToast uses
  `text-green-600 dark:text-green-400` instead of the module's own `text-success` token.
