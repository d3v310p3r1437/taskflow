---
name: pattern-freetext-key-no-canonicalization
description: Free-text grouping keys (category etc.) split the bank on case/whitespace variants; and the canonicalize helper, applied AFTER Zod min(1), can turn "   " into an empty key
metadata:
  type: project
---

When a module deliberately drops an FK lookup table in favour of a free-text grouping
column (first seen: `wordsearch_words.category`, see
[[convention-wordsearch-module-baseline]]), writes only `.trim()` the value. Postgres
`eq()` and `SELECT DISTINCT` are case- and whitespace-sensitive, so "Нийслэл",
"нийслэл" and "Ан  амьтан" become separate buckets: the filter dropdown lists near-
duplicates, dup detection on (category, language, word) misses real duplicates, and any
future generator that draws "a pool per category" gets a split pool.

**Why:** free-text was chosen for good reasons (bilingual categories can't live in a
single-language reference table), but the reference table was also what used to
guarantee canonical spelling.

**How to apply:** whenever a review touches a free-text column that is used as a
grouping/dedup key, check for canonicalization at write time
(`category.trim().replace(/\s+/g, " ")`) and case-insensitive matching/dedup
(lowercased dupKey, or a `*_normalized` companion column + a functional index).
Cheapest before the first `db:push`. Related: [[pattern-id-array-not-deduped-unique-violation]].

**Follow-up gotcha — canonicalize AFTER Zod defeats `min(1)`:** the fix is normally
applied in the action body (`const category = canonicalizeCategory(parsed.data.category)`)
*after* `schema.safeParse`. `z.string().min(1)` passes on `"   "`, so the canonicalizer
then produces `""` and an empty grouping key is written — worse than the pre-fix junk
value because it is invisible in the DISTINCT dropdown. Same shape applies to any
trim/sanitize/normalize helper run after validation. Fix: put the transform inside the
schema (`z.string().trim().min(1, m.required).max(100, m.max(100))`) so the length rules
see the canonical value; the client-side `!v.trim()` check does NOT cover the server
action, which is a public POST surface.
