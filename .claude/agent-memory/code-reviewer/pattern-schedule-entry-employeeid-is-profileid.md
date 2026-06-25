---
name: pattern-schedule-entry-employeeid-is-profileid
description: scheduleEntries.employeeId is a FK to employeeProfiles.id (NOT users.id); report queries join employeeProfiles→users for names
metadata:
  type: project
---

In the work-schedule module, `scheduleEntries.employeeId` references `employeeProfiles.id`, not `users.id`. Confirmed in src/db/schema/shift-types.ts:94.

**Why:** scheduling is HR-profile-centric; a user without an employee profile has no schedule. getMyMonthlySchedule resolves the session userId → employeeProfiles row (org-scoped) → employeeId, then queries entries by that profile id.

**How to apply:** When reviewing schedule report/aggregation code, the join chain is scheduleEntries → employeeProfiles (id) → users (userId) for names/positions. Org isolation must be enforced on employeeProfiles.organizationId, not just users. The employeeId param in setScheduleEntry/bulkSetEntries is org-validated against employeeProfiles. See [[convention-org-isolation-fk]].
