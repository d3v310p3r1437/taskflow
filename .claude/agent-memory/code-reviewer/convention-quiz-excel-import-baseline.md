---
name: convention-quiz-excel-import-baseline
description: Quiz Excel import (bank) secure baseline — org-iso, magic-bytes, server-derived points, guardCell parity, commit re-validate
metadata:
  type: convention
---

Quiz "Асуултын сан" Excel import feature. Files: src/lib/quiz/import-parse.ts (pure parse),
src/server/actions/quiz-import.ts (previewQuizImport/commitQuizImport),
src/app/api/quiz/import-template/route.ts (exceljs template GET),
ImportQuestionsDialog.tsx.

**Secure baseline — do NOT re-flag:**
- Tenant isolation: orgId from session (getSessionOrgId), never client. Categories/existingTexts
  loaded org-scoped; auto-created categories + questions + answers all stamp orgId. No client orgId param.
- Permission: quiz:manage on preview, commit, AND template route.
- Points server-derived from difficulty via QUIZ_DIFFICULTY_POINTS — Excel points column ignored.
- Magic bytes: sniffExcel checks ZIP (PK) or OLE2 header; MIME/name not trusted. 10MB + 500-row caps.
- Formula-injection guardCell in template export matches audit-export pattern exactly
  (`/^[=+\-@]/` → prefix `'`). See [[pattern-client-export-no-sanitize]]. Import STORES raw text
  (correct — guard at export, not ingest).
- Transaction: category-create + question + answer insert all in one db.transaction.
- Parity with createQuestion (quiz-questions.ts): parseRow enforces 2–6 answers + exactly one correct
  (single correctNo). DB text col is `text` (unlimited); import caps (2000/1000) are stricter, no overflow.
- Commit re-reads + re-parses file server-side (readAndParse) — never trusts client/preview rows.
  Handles preview→commit file-swap correctly.
- Audit: action "quiz_question.imported", org from session, void writeAuditLog. Matches [[convention-audit-log]].

**Open minor issues (review 2026-07-21, re-verified 2026-07-21):**
- RESOLVED: errors-array bound — parseQuizWorkbook now `break`s at totalRows > IMPORT_MAX_ROWS after
  pushing one overflow error (max ~500 errors). Do NOT re-flag.
- Preview↔commit >500-row divergence (🟡): preview does NOT reject a >500-row file — returns ok with
  validCount up to 500 (import button enabled), but commit re-checks `parse.totalRows > IMPORT_MAX_ROWS`
  and rejects the whole file. User sees "500 асуулт импортлох", clicks, gets rejected. Security boundary
  (commit) is correct; the gap is preview UX. Fix: mirror the totalRows>MAX rejection in previewQuizImport.
- Zip decompression bomb (🔵): sniffExcel accepts any ZIP magic (PK) → XLSX.read decompresses in memory;
  10MB input can expand large. Mitigated by 10MB cap + quiz:manage (trusted admins). Low priority.
- Category match ignores isActive (🔵): categoriesByName loads ALL org categories; an inactive category
  is matched+reused, so imported questions can land in an inactive category. Minor.
- commit inserts questions+answers sequentially (up to ~1000 awaits in one tx). Acceptable at scale
  target (10 orgs/200 users) but could batch.
- quiz_categories has NO unique(organizationId,name); concurrent auto-create can duplicate a category
  (pre-existing — manual createCategory has same gap).
