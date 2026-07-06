---
name: pattern-bulk-optimistic-no-pending
description: RESOLVED — monthly-schedule bulk auto-fill now adds pending keys before await and removes them after; spinner + disable now correct
metadata:
  type: project
---

RESOLVED. MonthlyScheduleClient auto-cycle fill (first 24h shift → D+4,D+8,...) now adds all `${employeeId}_${d}` keys to the `pending` Set before `await bulkSetEntries` and deletes them after (MonthlyScheduleClient.tsx:195-201), matching the single-cell pattern. Key format matches ScheduleMatrix.tsx:229 `${emp.id}_${dateStr}`, so filled cells show the spinner and are disabled mid-save.

**Why kept:** documents that the earlier no-pending gap is fixed, so future reviews don't re-flag it.

**Still open (see [[pattern-bulk-upsert-overwrites-occupied]] and [[pattern-schedule-autocycle-race]]):** the pending-per-cell lock only disables that one cell — a click on a *different* cell of the same employee is not blocked, so two `isFirst24h=true` cycles can still race.
