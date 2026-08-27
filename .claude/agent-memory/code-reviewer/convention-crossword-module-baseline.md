---
name: convention-crossword-module-baseline
description: Crossword (Үгийн сүлжээ) Үе 1 question-bank baseline — org-iso/perm/normalize-always-server/import mirrors quiz; what is verified-safe and what stays open
metadata:
  type: convention
---

"Үгийн сүлжээ" Үе 1 = question bank only (CRUD + Excel import). Files:
src/db/schema/crossword.ts, src/lib/crossword/{normalize,import-parse}.ts,
src/lib/validators/crossword.ts, src/server/actions/crossword-{questions,import}.ts,
src/app/api/crossword/import-template/route.ts, src/app/(app)/(guarded)/crossword/bank/**.
Built as a near-copy of the quiz bank — see [[convention-quiz-excel-import-baseline]].

**Verified secure — do NOT re-flag:**
- orgId always from `getSessionOrgId()`; every select/insert/update/delete filters
  `organizationId`. No client orgId param anywhere.
- `crossword:manage` on every action + on the template GET route.
- `answer_normalized` is ALWAYS recomputed server-side (`validateAnswer` in create/update,
  `parseRow` in import). Zod object strips unknown keys, so a client-sent `answerNormalized`
  cannot reach the insert. Cyrillic-only regex cannot be bypassed on any write path.
- Import: magic-byte sniff, 10MB cap, 500-row cap enforced on BOTH preview and commit
  (fixes the quiz preview/commit divergence), commit re-reads+re-parses the file server-side.
- Import always writes `categoryId: null` by design; the parser deliberately has NO category
  column (an extra "Ангилал" column in the file is silently ignored — explicit user requirement).
- guardCell present in the template route, though the template contains only hardcoded examples.
- Rendering is plain JSX text interpolation — no dangerouslySetInnerHTML, no XSS surface.
- Audit: `crossword_question.{created,updated,toggled,deleted,imported}`, `void writeAuditLog`,
  outside tx, org from session. Matches [[convention-audit-log]].

**Open / known (as of 2026-08-27):**
- No UNIQUE on (organizationId, answerNormalized); duplicates are warned about but imported.
  In-file duplicates are not even counted (existing-set snapshot taken before parse) — inherited
  from quiz, but matters more here because the Үе 2 grid generator picks words by answer.
- Quiz `deleteCategory` does not count crossword rows — see [[pattern-shared-parent-delete-guard-blind-to-new-child]].
- Palette drift `text-green-600`/`text-amber-600` instead of `text-success`/`text-warning`
  (copied verbatim from quiz ImportQuestionsDialog). See [[pattern-status-colors]].
- List filters (page/pageSize/search) are not Zod-validated / not clamped — inherited from
  quiz `getQuestions`. See [[pattern-server-action-no-zod-validate]].
- DeleteQuestionButton does not refresh the client list (no onDeleted callback / isPending
  guard) — also inherited from quiz.
