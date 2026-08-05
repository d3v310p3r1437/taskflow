---
name: pattern-live-session-detail-baseline
description: getLiveSessionDetail secure baseline — quiz:manage + org head-guard; getLeaderboard org-less but caller-validated
metadata:
  type: project
---

`getLiveSessionDetail(sessionId)` in src/server/actions/quiz-report.ts is a secure baseline — do NOT re-flag on future passes.

- Gated by `requirePermission("quiz:manage")` (org-level admin cap, NOT unit-scoped) + `getSessionOrgId()`.
- Head query org-validates the session (`and(eq(id,sessionId), eq(organizationId,orgId))`), fail-closed "Сесс олдсонгүй.".
- Child queries (participantRow, answerAgg, `getLeaderboard`, correctRows) filter by sessionId/questionId only, NOT org — acceptable DiD because head query already org-validated sessionId first. This is the CORRECT usage of the otherwise-org-less `getLeaderboard` (see [[pattern-live-quiz-shared-helper-no-org-filter]]).
- Full leaderboard shown regardless of report scope BY DESIGN — quiz:manage = organizer, session is a real event; correct per author note.
- AuthError catch uses `err.code` (UNAUTHENTICATED vs FORBIDDEN), correct — see [[pattern-autherror-message-vs-code]].

**Why:** Live quiz report Phase 4 add — employee personal stat card (reuses `LiveReportData.employees` full aggregate, no N+1) + session detail dialog (lazy per-session, batched queries).
**How to apply:** When reviewing quiz-report changes, treat this action as vetted. Only re-check if org head-guard or the quiz:manage gate is removed.

Minor open notes (not blocking): correctRows Map keeps one correct-answer text per question (multi-answer quizzes show only one); question pct = correctCount/participantCount understates for late-joiners (joinedAtQuestionIndex). Both analytic nuances, 🔵.
