---
name: convention-survey-anonymity-baseline
description: Survey Phase 2 take+report anonymity model — user_id always stored, report never returns it, names fetched only when !isAnonymous
metadata:
  type: project
---

Survey Phase 2 (take + report) anonymity is implemented correctly — treat as the secure baseline, do
NOT re-flag on future survey reviews.

**Storage (always identified):** `survey_responses.user_id` is ALWAYS stored (notNull), even for
anonymous surveys. It exists only for dedup (UNIQUE(survey_id,user_id)) and re-edit ownership — never
for reporting. Anonymity is a *read-side* guarantee, not a storage one.

**Report (src/server/actions/survey-report.ts `getSurveyReport`):**
- `SurveyReportData` type has NO user_id / respondent-id field; only aggregate counts.
- Respondent names are fetched from `users` ONLY inside `if (!survey.isAnonymous)` (line ~110). For
  anonymous surveys the users table is never queried for names.
- `textAnswers[].respondentName` is forced `null` when `survey.isAnonymous` (line ~185), independent of
  whatever nameByResponse holds.
- All queries org-scoped (`eq(organizationId, orgId)`), permission = `survey:manage`.

**Take flow (src/server/actions/survey-take.ts):** `getMySurveys`/`getSurveyForResponse`/`submitResponse`
only ever touch the caller's OWN response (`eq(userId, session.user.id)`), so no cross-user leak path.
`submitResponse` server-enforces: window (`closesAt`/`opensAt` via `windowState`), targeting
(`isUserTargetedBySurvey`), is_required per question type, and validates option ids against org-scoped
`survey_question_options` before insert. Upsert = update submittedAt + delete old answers + insert new,
all inside `db.transaction`. Correct.

**UI:** SurveyReportClient + SurveyRespondClient render answer/question text via JSX interpolation
(`{t.text}`, `{q.text}`) — React auto-escapes, no dangerouslySetInnerHTML. No XSS.

**Residual (minor, not blockers):** (1) low-N statistical deanonymization is inherent to any anonymous
survey with a tiny targeted group — design property, not a code bug. (2) `participationPct` can exceed
100% if a past responder is no longer in the resolved target set. (3) `surveyResponseInputSchema.answers`
has no `.max()` cap.
