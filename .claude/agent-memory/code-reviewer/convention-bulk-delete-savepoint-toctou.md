---
name: convention-bulk-delete-savepoint-toctou
description: Bulk-delete pattern for FK-restrict snapshotted rows — per-row SAVEPOINT + pre-check skip + deleted-only image cleanup
metadata:
  type: project
---

Bulk-delete of quiz questions (`bulkDeleteQuestions`, quiz-questions.ts) establishes the module's bulk-delete pattern for rows protected by `onDelete: "restrict"` snapshot FKs (quiz_attempt_questions / live_session_questions / live_answers all reference quiz_questions.id with restrict).

Pattern shape:
- Org-isolate first: `owned` = select where org+inArray(ids); foreign ids silently dropped.
- Pre-check in-use via the three snapshot tables (by questionId; ownedIds already org-verified so no org filter needed).
- Delete deletable rows inside an outer `db.transaction`, each row wrapped in a nested `tx.transaction()` (postgres-js → SAVEPOINT). A TOCTOU race (row became in-use after pre-check → FK restrict throw) rolls back only that savepoint; batch continues, `raceSkipped++`.
- Image cleanup only for `deletedSet` (successfully deleted); answer image URLs fetched BEFORE delete.
- `skippedInUse = inUse.size + raceSkipped`. Accounting: deleted + skippedInUse = owned.length.

**Why:** matches single deleteQuestion's FK-restrict rule (never destroy snapshotted history) while surviving partial failures in a batch.

**How to apply:** for any future bulk-delete over FK-restrict snapshots, reuse this shape. Caveats to verify each time — (1) postgres-js aborted-tx + `ROLLBACK TO SAVEPOINT` recovery is version-sensitive; confirm the batch actually continues after a real FK throw via integration test. (2) questionIds input is hand-validated (array/dedup/1-100), NOT Zod — deviates from CLAUDE.md, consistent with [[pattern-server-action-no-zod-validate]]. (3) Fully-skipped batch (deleted:0 early return) writes no audit log. (4) **Broad inner catch bug**: the per-savepoint `catch { raceSkipped++ }` swallows ANY error (deadlock, 25P02, code bug), not just FK-restrict (PG code `23503`) — mislabels genuine failures as "in use" and hides them. Correct shape: narrow to `if (e.code === "23503") raceSkipped++; else throw e`. Flagged 🟡 as of 2026-07-30 review; not yet fixed. (5) Pre-check snapshot queries omit organizationId filter — safe because ownedIds are already org-verified (questionId is PK), but a DiD gap since snapshot tables all carry organizationId.
