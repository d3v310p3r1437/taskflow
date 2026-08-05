---
name: pattern-live-scheduled-start-precedence
description: checkScheduledStarts OR(session.scheduledStartAt, quiz.liveScheduledAt) — stale quiz-level schedule force-starts a manual session
metadata:
  type: project
---

`src/lib/live-quiz-tick.ts` `checkScheduledStarts` selects lobby sessions where
`or( scheduledStartAt<=now , and(quiz.liveStartType="scheduled", quiz.liveScheduledAt<=now) )`.

Bug surface: the second (backward-compat) branch keys off QUIZ-level fields, independent of the
session's own intent. If a quiz has `liveStartType="scheduled"` with `liveScheduledAt` in the PAST,
then a freshly-created session for that quiz with `scheduledStartAt=NULL` (host chose manual via
LiveSessionForm autoStart=off) will AUTO-START IMMEDIATELY against intent. Session-level manual can't
override stale quiz-level scheduled. Server-authoritative start itself is correct (client countdown
display-only; doStartSession guards `status="lobby"`; tick query filters lobby so no re-start after
manual). datetime-local parsed via `new Date(str)` in server TZ (same as existing liveScheduledAt) —
fires at server-tz instant, not user-picked instant if TZ differs.

**How to apply:** prefer session-level `scheduledStartAt` as sole source; only fall back to quiz-level
when session.scheduledStartAt IS NULL AND session was created pre-migration. Related [[pattern-feed-auto-tz-mix-duplicate]] for TZ footgun.
