---
name: convention-crossword-close-expiry
description: Crossword close/expiry model — 3-state status, existing attempt bypasses ALL gates by design, crossword_targets immutable, report is org-wide at crossword:manage
metadata:
  type: project
---

Үгийн сүлжээ хаах/хугацаа (2026-08 diff) design decisions, so future reviews do not re-litigate them:

- `crosswords.status = draft | published | closed`; `availableFrom/availableTo` are **nullable**
  (unlike quizzes, where availableFrom is NOT NULL) — a crossword may be open-ended and closed manually.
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

**How to apply:** when reviewing crossword changes, the above are accepted baseline — do not re-flag.
Open gaps worth flagging instead: the time window is not exposed in `MyCrosswordItem`, so /quiz shows a
playable button for expired/not-yet-open crosswords; `getMyCrosswords` filters `status IN
(published, closed)` + audience membership with NO existing-attempt exception, so an unpublished
(→draft) crossword strands an in_progress attempt with no way to reach it.
Related: [[pattern-new-status-blind-sibling-guards]], [[convention-quiz-take-secure-baseline]].
