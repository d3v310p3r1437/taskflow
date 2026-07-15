---
name: convention-quiz-take-secure-baseline
description: Quiz Phase 2 take-flow security baseline — server-authoritative scoring/timer/randomization, isCorrect never sent during attempt; do NOT re-flag these
metadata:
  type: convention
---

Quiz Phase 2 take flow (src/server/actions/quiz-take.ts + quiz-take-server.ts) is a **secure baseline** — do NOT re-flag:

- **isCorrect never leaves server during attempt**: `loadAttemptQuestions(id,org,includeCorrect)` fetches isCorrect from DB but the returned `answers.map` omits it always; `correctAnswerId`/`explanation` only populated when `includeCorrect=true` (result view with resultVisibility="answers"). `loadAttemptForTake` never selects isCorrect at all.
- **Scoring server-side only**: `finalizeAttempt` looks up correct answers from quizAnswers WHERE isCorrect=true (org-scoped), compares to snapshot selectedAnswerId. No endpoint accepts a score from client.
- **Timer server-authoritative**: `isExpired(startedAt, durationMinutes)` re-checked in submitAnswer (auto-finalizes expired), submitAttempt (picks submitted vs expired), and startAttempt resume path. Client countdown is UX only.
- **Random selection**: `ORDER BY random() LIMIT n` per composition row server-side, snapshot into quiz_attempt_questions.
- **Ownership + targeting**: attempt.userId===session.user.id checked in submitAnswer/submitAttempt/getAttemptResult/take-page; startAttempt verifies quiz_targets membership + maxAttempts (submitted+expired count).
- **Certificate route** (api/quiz/[attemptId]/certificate): checks session, ownership, passed, certificateEnabled; orgId from user's DB row (session-derived), not client.
- `finalizeAttempt` Promise.all of tx updates is FINE — postgres.js pipelines queries on one tx connection.

**Open gaps worth flagging** (not yet fixed): startAttempt has no advisory-lock/unique constraint → concurrent tabs can create 2 in_progress attempts or race past maxAttempts; quiz_targets membership check omits org filter (DiD only, quizId already org-verified). See [[pattern-quiz-feasibility-client-orgid]] for the one real authz hole.
