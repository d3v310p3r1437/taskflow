---
name: convention-crossword-close-expiry
description: Crossword close/expiry model — 3-state status, existing attempt bypasses ALL gates by design, crossword_targets immutable, report is org-wide at crossword:manage
metadata:
  type: project
---

Үгийн сүлжээ хаах/хугацаа (2026-08 diff) design decisions, so future reviews do not re-litigate them:

- `crosswords.status = draft | published | closed`. The two nullable timestamp columns were RENAMED
  2026-09-01: `available_from/available_to` → `registration_opens_at/registration_closes_at`, with the
  OPPOSITE meaning (registration window, not play window). Quiz still uses `available_from/to` NOT NULL —
  never conflate the two modules.
- `startCrosswordAttempt` pre-selects the user's `crossword_attempts` row BEFORE validating
  status/window/audience. An EXISTING attempt skips all of them **on purpose** so a player can finish
  after close/expiry. This is safe because the only writer of `crossword_attempts` is that same action,
  so "attempt exists ⇒ it was validated at creation" holds.
- Concurrency is fine: `pg_advisory_xact_lock(hashtext(crosswordId+":"+userId))` + re-select inside the
  tx + `UNIQUE(crossword_id, user_id)`. Only residual is a ms-wide TOCTOU (admin closes between the
  outside-tx validation and the insert) — benign, do NOT flag as a race.
- `crossword_targets` is written ONLY in `createCrossword` and never updated/deleted (there is no
  updateCrossword and no audience-edit action). So the "existing attempt skips audience check" hole is
  currently unreachable. **If an audience-edit action is ever added, this becomes a real gap** — revisit.
  For `audienceType="all"`, `isCrosswordAudienceMember` returns `true` unconditionally (no isActive check).
- `getCrosswordReport` intentionally has NO unit-scope resolver (unlike quiz-report's
  `resolveReportScope()`): `crossword:manage` = org-wide. avgScorePct = correct/total LETTERS, not
  `attempts.score` (which includes the time bonus).

### Auto-finish-on-close model (2026-08-28 round, race-verified — do NOT re-litigate)

- `closeCrossword` = ONE tx: conditional claim `UPDATE crosswords SET status='closed' WHERE
  status='published'` (0 rows ⇒ throw `CrosswordCloseConflictError`), then sweep `in_progress`
  attempts, grade from `draft_answers`, one `UPDATE crossword_attempts ... FROM (VALUES ...)`
  carrying `WHERE status='in_progress' AND organization_id=` as the per-row claim.
- Mutual exclusion with `startCrosswordAttempt` is REAL and verified: close's `UPDATE crosswords`
  takes FOR NO KEY UPDATE; start's in-tx `SELECT ... FOR UPDATE` on the same row conflicts with it.
  (A bare `INSERT INTO crossword_attempts` only takes FOR KEY SHARE, which does NOT conflict — the
  explicit `FOR UPDATE` is load-bearing, don't "simplify" it away.) No deadlock: lock order is
  always crosswords → crossword_attempts → crossword_answers in every writer.
- `db.execute()` on postgres-js returns the row array DIRECTLY (not `{rows}`); `as unknown as T[]`
  is the codebase-wide cast, see badges-auto.ts.
- Design gap, accepted: attempts with `draft_answers IS NULL` are deliberately left `in_progress`
  and close never re-runs, so they can linger. Player can still submit (submit only checks attempt
  status). Flag only the mismatch with UI copy, not the design.

### Round 3 verified (2026-09-01) — do NOT re-flag

- `startCrosswordAttempt`'s tx no longer calls `isCrosswordAudienceMember` while holding the
  `FOR UPDATE` lock (pool-exhaustion fix). This is SAFE **only because** `crossword_targets` and
  `crosswords.audience_type` are write-once (verified repo-wide: single insert in `createCrossword`,
  no update/delete anywhere incl. scripts/). The outer pre-check runs before `db.transaction()`.
  **If an audience-edit action is ever added, the tx-internal audience re-check must come back**
  (do it with `tx`, never the global `db`).
- `closeCrossword` chunks `crossword_answers` inserts at 1000 rows (5 bind params/row: attemptId,
  organizationId + GradedAnswer{placementId, submittedWord, isCorrect}); loop is inside the same tx
  so atomicity holds. The `UPDATE ... FROM (VALUES ...)` claim is still unchunked (6 params/attempt,
  ~10.9k attempt ceiling) — unreachable at the ~200-user scale, do not flag.
- `skippedCount = activeAttempts.length - toFinalize.length` counts ONLY empty/NULL-draft attempts;
  attempts that lost the race to a concurrent `submitCrosswordAnswers` are in neither counter —
  intentional, the three numbers do not sum.

### Үе 5 — Join/registration flow (2026-09-01)

- `src/lib/crossword/phase.ts` `computeCrosswordPhase(status, opensAt, closesAt, now)` is the single
  source of the phase; computed SERVER-side (getMyCrosswords / start / join / startCrosswordPlay).
  `CrosswordDetailClient` also calls it client-side for button visibility (client clock) — server still
  authoritative, do not flag.
- **`registrationClosesAt = null` ⇒ phase never leaves `registration` ⇒ nobody can ever play** until an
  admin presses "Тоглолт эхлүүлэх" (`startCrosswordPlay`, which just sets `registrationClosesAt = now()`).
  Every pre-existing published crossword has NULL in both columns, so the rename flipped them all from
  "always playable" to "registration, waiting for admin". Intentional, but it is a live-data behavior flip.
- There is NO automatic end of play anymore (the old `availableTo` was the only auto-expiry).
  `closeCrossword` is now the ONLY terminator; abandoned attempts linger until an admin closes.
- `crossword_participants` (UNIQUE(crossword_id,user_id)) is INSERT-ONLY, written only by
  `joinCrossword`, which checks `isCrosswordAudienceMember` first. Verified repo-wide: no update/delete,
  no unjoin action. So "participant row exists ⇒ audience was checked" holds, and
  `startCrosswordAttempt` legitimately dropped its audience check in favour of a participant lookup —
  strictly STRONGER than before (for `audienceType="all"` the old check was `return true`).
  **If a "Гарах/unjoin" or audience-edit action is ever added, both the pre-check AND the tx-internal
  skip break.** Same clause as the crossword_targets one above.
- `joinCrossword` uses plain INSERT + `onConflictDoNothing` with no lock — CORRECT: the only race it
  creates is a duplicate row, which UNIQUE settles. Residual is the same ms-wide TOCTOU already accepted
  for `startCrosswordAttempt` (join committing just after `startCrosswordPlay`) — benign, do not
  re-litigate as a race.

**How to apply:** when reviewing crossword changes, the above are accepted baseline — do not re-flag.
Open gaps worth flagging instead: the time window is not exposed in `MyCrosswordItem`, so /quiz shows a
playable button for expired/not-yet-open crosswords.
(RESOLVED 2026-08-28: `getMyCrosswords` now uses `status='published' OR id IN (my attempts)`, so an
unpublished/closed crossword no longer strands an in_progress attempt.)
Related: [[pattern-new-status-blind-sibling-guards]], [[convention-quiz-take-secure-baseline]],
[[pattern-global-db-inside-transaction]], [[pattern-unbounded-batch-insert-param-limit]],
[[pattern-debounce-autosave-no-maxwait]].
