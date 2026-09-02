---
name: convention-wordsearch-module-baseline
description: Word Search (Үг олдог) Үе 1 word-bank + Үе 2 grid-gen baseline — deliberate deviations from crossword, what is verified-safe (do NOT re-flag) and what stays open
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
