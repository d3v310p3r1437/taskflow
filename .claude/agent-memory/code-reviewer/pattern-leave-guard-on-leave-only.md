---
name: pattern-leave-guard-on-leave-only
description: (guarded) layout + restrictedMode guard only checks profileStatus==="on_leave", ignores "archive"; management bypass via MANAGEMENT_PERMS allowlist
metadata:
  type: project
---

Leave restriction UX (src/lib/leave-guard.ts, src/app/(app)/(guarded)/layout.tsx, app/(app)/layout.tsx restrictedMode, sidebar.tsx restrictedMode prop):
- On-leave employees are redirected to /my-profile and sidebar collapses to a single nav item.
- /my-profile lives OUTSIDE the (guarded) route group, so the redirect does NOT loop. Verified: src/app/(app)/my-profile exists at (app) level, guarded group at (app)/(guarded).
- isManagementUser(permissions) = has "*" OR any of MANAGEMENT_PERMS allowlist → bypasses the restriction.

**Why:** on_leave staff should not keep working in the app during leave, but managers/HR still need access while themselves on leave.

**How to apply / known gaps to flag on future edits:**
- Guard checks ONLY profileStatus==="on_leave". profileStatus also has "archive" (terminated). Archived users are NOT redirected by this guard — they rely on users.isActive=false blocking login instead. If a path archives without deactivating login, archived users get full UI. Worth confirming termination always sets isActive=false.
- The guard is layout-level (cosmetic/navigational) — it does NOT block server actions. on_leave users are blocked from RECEIVING assignments (see [[convention-profile-status-active-filter]]) but a determined on_leave user can still POST to mutation server actions for things they own (e.g. submit their own task). Server actions do not call isManagementUser. This is defense-in-depth gap but low-severity given they only reach their own resources.
- MANAGEMENT_PERMS is a hardcoded allowlist; new management permission keys must be added here or those managers get locked out while on leave.

**Server-side on_leave gating now appearing in actions (2026-06-24):**
- `requestLeave` (annual-leave.ts) blocks `profileStatus==="on_leave"` but NOT `"archive"`. resolveMyProfile now selects profileStatus. Same on_leave-only blind spot as the layout guard — archive still allowed to request annual leave (semantically wrong; archived = terminated).
- `approveLeaveRequest` does NOT re-check profileStatus at approval — a request created while active can be approved after the employee went on_leave/archive. Matches the recurring "approve skips re-check" pattern [[pattern-approve-no-recheck]].
- meetings.ts addAssignment/addTargets/getOrgActiveUsers/getOrgUsersForDelegation now exclude on_leave via leftJoin employeeProfiles + `or(isNull(emp.id), eq(profileStatus,"active"))` (the [[convention-profile-status-active-filter]] idiom — excludes both on_leave AND archive, keeps profile-less). skippedUserCount only counts the USER-recipient branch; POSITION-recipient on_leave members are silently dropped with no warning.

Related: [[convention-profile-status-active-filter]] [[pattern-approve-no-recheck]]
