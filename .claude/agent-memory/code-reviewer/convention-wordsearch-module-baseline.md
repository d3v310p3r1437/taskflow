---
name: convention-wordsearch-module-baseline
description: Word Search (Үг олдог) Үе 1 word-bank baseline — deliberate deviations from crossword, what is verified-safe (do NOT re-flag) and what stays open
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
