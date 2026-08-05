---
name: convention-quiz-audience-dynamic-all
description: quiz audienceType="all" resolved DYNAMICALLY (all active org users); units/positions/users stay quiz_targets snapshot
metadata:
  type: project
---

`src/lib/quiz/audience.ts` — `getQuizAudienceUserIds(orgId, quizId, audienceType)` and
`isQuizAudienceMember(orgId, quizId, userId, audienceType)`.

- `audienceType="all"` → resolved live from `users WHERE organizationId=orgId AND isActive=true`.
  So users registered AFTER quiz creation still see/join. `isQuizAudienceMember` returns `true`
  unconditionally for "all" (auth session already implies active org member).
- other audience types (units/positions/users) → still `quiz_targets` snapshot lookup (resolved
  userIds frozen at creation, see [[pattern-target-snapshot-not-reconstructable-on-edit]]).
- `quizzes.audience_type` DEFAULT is `"all"` — so any quiz that didn't explicitly target becomes
  org-wide. publishQuiz + createLiveSession broadcast notify to this audience (200-user burst OK at scale).

Callers: joinLiveSession (membership gate), getMyLiveSessions (`or(inArray(targetedIds), eq(audienceType,"all"))`),
publishQuiz notify, createLiveSession notify. All org-scoped.

**Why:** replaces the old quiz_targets-only join gate which excluded new hires from org-wide quizzes.
**How to apply:** do NOT re-flag "join skips quiz_targets" — for "all" it's intended. DO check any NEW
caller passes orgId from session and that non-"all" paths still snapshot.
