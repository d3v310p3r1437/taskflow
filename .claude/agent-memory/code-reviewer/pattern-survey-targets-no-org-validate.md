---
name: pattern-survey-targets-no-org-validate
description: RESOLVED in Phase 2 — createSurvey/updateSurvey now org-validate targets via resolveSurveyTargets; was a Phase 1 injection hole
metadata:
  type: project
---

**RESOLVED — Survey Phase 2 (2026-07-17).** `survey.ts` now defines `resolveSurveyTargets(orgId,
audienceType, targets)` and both `createSurvey` (line ~118) and `updateSurvey` (line ~348) call it
before insert. It derives `targetType` from `audienceType` (not the client row's type) and org-scopes
each id via `inArray(...ids)` + `eq(organizationId, orgId)` against orgUnits/positions/users, dropping
any foreign id. Empty resolve for non-`all` audience → error. This closes both the cross-tenant
injection AND the type/audience mismatch flagged below. Forward `resolveSurveyTargetUserIds` (used by
report totals + publish notify) is likewise org+isActive scoped. Do NOT re-flag survey targeting as an
org hole.

--- Original Phase 1 finding (now fixed), kept for context ---

Survey Phase 1 stored raw targeting selections (`survey_targets.target_type` + `target_id` for
unit/position/user) but the server NEVER validates the client-supplied `target_id` belongs to the
session org. `createSurvey` (src/server/actions/survey.ts ~126-135) and `updateSurvey` (~350-359)
map `d.targets` straight into inserts with only `organizationId: orgId` stamped on the row — the
`target_id` itself is trusted verbatim from the client payload.

An actor with `survey:manage` in org A can POST a survey whose targets carry org B's unit/position/user
UUIDs. In Phase 1 these are just inert rows, but Phase 2 (expand targets → participants) will read them
and leak/target cross-tenant. Classic stored-injection that surfaces one phase later.

**Contrast with Quiz (the reference impl, secure):** quiz.ts never stores raw target ids. It calls
`resolveTargetUserIds(orgId, audienceType, targetIds)` which runs org-scoped `inArray(users.id, ids)`
+ `eq(users.organizationId, orgId)` (also for orgUnitId/positionId), so any foreign id is silently
dropped before insert. Survey should do the same: validate each target_id against org-scoped
units/positions/users inside the tx before inserting.

**Also:** server does not enforce that `targets[].type` matches `audienceType` (client sets it via
AUDIENCE_TO_TARGET map, but server trusts the row's own `type`). 🟡 data-consistency, secondary to the
org hole.

**How to apply:** This is the same family as [[convention-org-isolation-fk]] and
[[pattern-client-fileurl-attachment-injection]] — any client-supplied FK id (target/recipient/attachment)
must be re-validated against the session org before persistence, even when a sibling read helper
(getSurveyTargetOptions) only returns own-org options. Returning safe options ≠ validating the write.
