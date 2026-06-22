---
name: convention-meeting-manage-vs-assign
description: meetings module permission model — meeting:assign REMOVED, all manage+staffing actions now require meeting:manage
metadata:
  type: project
---

Meetings module permission model (UPDATED 2026-06-22 — `meeting:assign` REMOVED entirely):
- `meeting:manage` (single privilege): create/update/delete meetings AND assignments AND add targets. Helper `canManageMeetings(perms)` = `*` || `meeting:manage`.
- `meeting:evaluate`: evaluate fulfillments (Үе 2).
- The old two-tier split (`meeting:assign` as a lower "нэгжийн удирдлага" privilege) was dropped — `canAssignMeetings` helper deleted, no dead refs remain.

Mutating actions and guards in `src/server/actions/meetings.ts` (all `requirePermission("meeting:manage")`):
- createMeeting/updateMeeting/deleteMeeting/addAssignment/updateAssignment/deleteAssignment/addTargets.
- getOrgPositions/getOrgActiveUsers → return `[]` unless canManageMeetings — gated read helpers for assign UI.
- getMeetings/getMeetingById → canManage sees all org meetings; everyone else only meetings where they are a target. Org filter (organizationId=orgId) always applied first, so target-only branch can't leak cross-org.

Fulfillment lifecycle actions (writeFulfillment/submitFulfillment/delegateFulfillment) are OWNERSHIP-only (no permission) — assignee or delegated specialist. Must stay this way; do NOT add requirePermission to them.

getOrgUsersForDelegation + delegateFulfillment are org-unit scoped: resolve session user's own userOrgUnits.orgUnitId list; delegation target must share a unit. Both guard empty myUnitIds before inArray (returns [] / clear error). No special permission — any org member can delegate to a same-unit colleague.

UI gating in `src/app/(app)/meetings/[id]/page.tsx`: Edit/Delete meeting + AddAssignmentDialog + AddTargetsDialog all under `canManage`; positions/orgUsers fetched only when `canManage`.

**Why:** the assign-without-manage tier was never exercised by seed data and added complexity; collapsing to one privilege simplified the model.
**How to apply:** when reviewing new meeting mutations, expect `meeting:manage`. Any lingering `meeting:assign`/`canAssign` reference is dead code. Stale comment at meetings.ts addTargets header still says "Requires meeting:assign or meeting:manage" — comment only, code is correct.

Seed (`scripts/seed.ts`): idempotent cleanup block deletes the old `meeting:assign` row (role_permissions first, then permissions) guarded by an existence check before re-seeding permDefs. See [[pattern-nav-item-missing-permission]] for related UI-gating gaps.
