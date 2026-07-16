---
name: pattern-quiz-report-baseline
description: Quiz Phase 4 report (getQuizReport) + perf-eval quiz reference — secure baseline, standard/live kept separate, mode-invariant reliance
metadata:
  type: project
---

Quiz Үе 4 тайлан (`src/server/actions/quiz-report.ts`) + perf-eval quiz reference card.

**Secure baseline (do NOT re-flag):**
- 3-level scope (hr:read→org / hr:read:unit→primary-unit users / else→self) copies [[pattern-report-action-hr-read-baseline]] + getRequestReport exactly; fail-closed empties on empty unit/user sets.
- Every query org-filtered: quizAttempts.organizationId / liveParticipants.organizationId. Child joins (quizzes/users/quizQuestions/quizCategories/liveSessions) reach org-scoped only via org-filtered base — no leak.
- baseStd NOW joins quizzes + `eq(quizzes.mode,"standard")` (DiD present in report too, not only perf-eval). Every std query innerJoins quizzes. Live via liveParticipants+liveSessions. Client sends only date filter; scope recomputed server-side from perms (unspoofable).
- Standard (percentage 0–100) vs Live (totalScore speed) kept SEPARATE; avgScorePct = AVG(quizAttempts.percentage) only, live never mixed in. Correct per requirement.
- ROUND(AVG,1) numeric returned as string → roundOne() does Number() coercion. Fine.
- Recharts inline hex + font-size text-[10px] allowed; no arbitrary color classes.

**Why:** invariant that quizAttempts holds ONLY standard attempts (quiz-take.ts is sole inserter, filters mode="standard"; live uses liveParticipants).

**How to apply:** BOTH quiz-report baseStd and perf-eval quiz block now defensively join quizzes + eq(mode,"standard"). Invariant is double-guarded; do NOT flag as missing. (Earlier baseline note that report lacked the guard is superseded as of Үе 4 commit 49c2a65.)

**Notes (non-bugs):** expired attempts DO set submittedAt (both finalize paths) so date filter never silently drops them; empty-expired count as 0% and drag standard AVG (partial-answer expired scored normally). Reference card uses MAX-best-per-quiz while report uses AVG-all-attempts → the two "дундаж %" figures legitimately differ.
