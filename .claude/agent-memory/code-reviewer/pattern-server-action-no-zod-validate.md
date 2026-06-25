---
name: pattern-server-action-no-zod-validate
description: Newer server actions sometimes skip the Zod validate step entirely, taking raw typed params (uuid/date strings) straight to DB; breaks validate→authorize→mutate convention
metadata:
  type: project
---

Some newly added server actions (e.g. monthly-schedule.ts setScheduleEntry/clearScheduleEntry/bulkSetEntries/getOrCreateScheduleMatrix) take positional params (scheduleId, employeeId, workDate, shiftTypeId...) and go straight to authorize→mutate with NO Zod parse. CLAUDE.md mandates validate(Zod)→authorize→mutate→revalidate for EVERY action.

Consequences observed:
- workDate is a free string written into a `date` column — malformed input becomes a DB error surfaced as raw, not a field error.
- employeeId is never checked to belong to the org/schedule before insert — only scheduleId+shiftTypeId get org-validated. A client can write a cell for any employeeProfiles.id (cross-org row injection via org-owned scheduleId).

**Why:** UPSERT-heavy grid UIs tempt devs to pass cell coords positionally and skip a schema; the validator file (shift-types.ts) had no monthly-schedule schemas at all.

**How to apply:** Flag any server action that takes more than ~1 scalar and never calls a `.parse()`. Specifically check that client-supplied FK ids (employeeId here) are org-revalidated, not just the obviously-keyed ones. Relates to [[convention-org-isolation-fk]].
