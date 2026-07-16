---
name: convention-quiz-live-list-latest-session
description: Quiz live list/detail "latest session per quiz" model + joinLiveSession finished-branch read guard; org-derived sessionId child counts
metadata:
  type: convention
---

Live-quiz separation refactor (getQuizzes/getQuizDetail/getMyLiveSessions/getMyQuizzes).

**Model:** one card per live QUIZ, not per session. "Latest session" = first row of `desc(liveSessions.createdAt)`, picked in-memory into a Map (first-wins). `activeSessionId` = first session whose status ∈ lobby/active/question_result. Standard vs live cleanly split: `getMyQuizzes` filters `mode="standard"`, `getMyLiveSessions` filters `mode="live"` + `status="published"`. No overlap on /quiz page.

**Secure baseline — do NOT re-flag:**
- All new queries org-filtered: targeted (quizTargets), liveQuizRows (quizzes), sessions/allSessions (liveSessions all now carry `eq(organizationId, orgId)` — getQuizzes previously LACKED it, now fixed).
- `joinLiveSession` finished branch: prior participant OR host may view results; non-participant targeted user blocked ("оролцоогүй"). Enforced at page load — live/[sessionId]/page.tsx calls joinLiveSession first, redirects on !ok. So finished-results access is properly gated.
- No N+1: each function is constant query count (Promise.all fan-out with empty-array guards).

**Minor gaps (context for future):**
- 🔵 DiD: liveParticipants count queries filter by `sessionId` only, no own org filter. Safe because sessionIds are org-derived upstream. Matches [[pattern-getfeed-child-query-no-org-filter]] family.
- 🟡 UX: MyLiveSessionList `deriveState` returns action="result" ("Дүн харах") for ANY finished session incl. targeted-but-never-joined users → button bounces them via joinLiveSession error. Should gate result action on `session.joined` (or host).
- 🔵 Re-running a live quiz hides prior session results from the card (only latest shown). By design.

Related: [[pattern-live-quiz-shared-helper-no-org-filter]] (getLiveSessionState/getLiveLeaderboard org-less — but joinLiveSession runs first here so path is protected).
