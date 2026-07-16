---
name: pattern-live-quiz-shared-helper-no-org-filter
description: live-quiz shared query helpers (getLiveSessionStatePayload/getLeaderboard) have NO org filter; SSE route org-guards but sibling server actions do not → cross-tenant leak
metadata:
  type: project
---

Quiz Phase 3 "Уралдааны горим" (live/Kahoot). `src/lib/live-quiz-queries.ts` helpers `getLiveSessionStatePayload` and `getLeaderboard` select by `sessionId` only — NO `organizationId` filter. They trust the caller to org-validate.

- `src/app/api/quiz/live/[sessionId]/stream/route.ts` DOES org-check + participant-check before calling → safe.
- server actions `getLiveSessionState` and `getLiveLeaderboard` in `src/server/actions/quiz-live.ts` — RESOLVED as of live random-selection change (2026-07): both now do a `belongs` pre-query (`liveSessions.id + organizationId=session orgId`) before calling the org-less helper. The helpers themselves still have no org filter (caller-trusts pattern), but every current action caller org-validates. Do NOT re-flag these two.

**Why:** recurring class in this repo — shared "core" query helper without own org filter (see [[convention-conflict-check-orgunit-scope]], [[pattern-unituser-query-no-org-filter]], [[quiz-feasibility-client-orgid]]). Guard added at ONE entry point (SSE route) but sibling entry points forgotten.
**How to apply:** when a shared query helper lacks an org filter, flag EVERY exported action that calls it, not just the one you happened to read. Prefer pushing the org filter into the helper.

Related same-feature bug: stream route calls `getLiveSessionStatePayload(sessionId, userId, liveSession.createdBy)` — passing `createdBy` as the `hostUserId` param makes `isHost = createdBy === createdBy = true` for EVERY participant in the SSE initial state. Client currently reads isHost from a page prop so UI is unaffected, but the payload field is wrong (latent).
