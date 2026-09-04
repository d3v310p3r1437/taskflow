---
name: pattern-content-match-first-hit-wins
description: Coordinate-based matching refactored to content-based matching — the first-hit loop that tests two variants (forward/reversed, normalized/raw) per candidate lets one candidate steal another's match, making a row permanently unreachable
metadata:
  type: convention
---

When a grader/resolver is rewritten from **identity matching** (exact ids/coords) to
**content matching** (compare a derived string against each candidate's text), the naive
shape is:

```ts
for (const c of candidates) {
  if (c.text === variantA || c.text === variantB) return c.id;
}
```

This is wrong whenever two candidates are variants of each other. First seen in
`src/lib/wordsearch/grading.ts` `computeSelectionMatch` (2026-09-04): a drag over the
"УУЛ" placement produces forward="УУЛ", reversed="ЛУУ"; if the "ЛУУ" row is earlier in
the (unordered) DB result, its `=== reversed` test fires first and steals the match →
"УУЛ" becomes permanently unfindable — the exact bug class the refactor was meant to kill.

**Why:** candidate order comes from an unordered `SELECT`, so the failure is
non-deterministic and only appears for specific word banks — it will not show up in a
hand-written unit test unless someone deliberately adds a reverse pair.

**How to apply:** whenever you review a loop that tests MORE THAN ONE derived variant of
the same input against a candidate list, require:
1. **Pass-per-variant, not candidate-per-variant** — scan all candidates for the highest
   priority variant (exact/forward/canonical) first, only then fall back to the next.
2. Prefer a candidate that is not already consumed/found, if that state is available.
3. Ask "can two candidates be variants of each other?" — dedup logic (e.g. wordsearch's
   `seenWords` Set on `wordNormalized`) only rules out *identical* text, never
   reverse/case/whitespace variants.

Related: [[convention-wordsearch-module-baseline]],
[[pattern-freetext-key-no-canonicalization]].
