---
name: pattern-position-snapshot-no-active
description: position→user snapshot resolution (userOrgUnits JOIN orgUnits) does not filter users.isActive; inactive employees get assigned
metadata:
  type: project
---

When an action resolves a position into its current users via `userOrgUnits JOIN orgUnits WHERE orgUnits.organizationId = orgId AND positionId = ...`, it filters by org correctly but does NOT join `users` to check `isActive`. The direct-user path in the same actions DOES check `isActive`. Result: deactivated employees still occupying a position get tasks/assignments.

**Why:** Recurs because position resolution joins userOrgUnits→orgUnits (not users), so isActive never enters the query. First seen in meetings module `addAssignment` (src/server/actions/meetings.ts), and the documented pattern matches `addMeetingTasks` described in CLAUDE.md.

**How to apply:** Whenever reviewing a position→user expansion, check that the query joins `users` and filters `users.isActive = true` for parity with the direct-user branch.
