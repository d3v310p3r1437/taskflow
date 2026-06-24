---
name: convention-profile-status-active-filter
description: Assignment-eligibility queries filter employeeProfiles via or(isNull(id), eq(profileStatus,"active")); on_leave/archive excluded
metadata:
  type: project
---

employeeProfiles.profileStatus has THREE values: "active", "on_leave", "archive" (NOT a Zod enum on the DB — the employee form Zod only allows ["active","archive"], but employee-employment.ts sets "on_leave" on leave grant and "archive" on termination).

Assignment-eligibility pattern (tasks.getAssignableUsers/createTasks, meetings.getOrgActiveUsers/addTargets, daily-briefing, hr-dashboard): users leftJoin employeeProfiles + `or(isNull(employeeProfiles.id), eq(employeeProfiles.profileStatus, "active"))`. The isNull arm keeps users WITHOUT a profile row eligible (profile is optional). This correctly excludes BOTH on_leave AND archive.

As of cleanup #4–#10 this clause is centralized as `export const activeProfileFilter` in src/lib/leave-guard.ts (module-level Drizzle `or()` fragment) and reused across tasks.ts + meetings.ts. Still requires a leftJoin on employeeProfiles in the query before use — the fragment references employeeProfiles.id/profileStatus columns but does NOT add the join itself. Module-level reuse is safe (Drizzle SQL builders are immutable, no per-query state).

**Why:** leave-management module restricts on_leave employees from receiving new tasks/meeting assignments; terminated→archive should likewise be inactive. employee-employment.ts also sets users.isActive — but archive can occur while isActive logic differs, so the profileStatus filter is the real guard.

**How to apply:** when reviewing any new "pick a person to assign work to" query, require this exact or(isNull, eq active) clause. A bare eq(profileStatus,"active") is a BUG — it silently drops every profile-less user. Conversely omitting the filter lets on_leave/archive users be assigned.

Related: [[pattern-leave-guard-on-leave-only]], [[convention-task-self-assign-guard]]
