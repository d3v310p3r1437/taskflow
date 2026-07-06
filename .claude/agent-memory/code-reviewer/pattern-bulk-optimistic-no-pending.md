---
name: pattern-bulk-optimistic-no-pending
description: monthly-schedule bulk auto-fill does optimistic setMatrix + bulkSetEntries but adds NO pending keys, so filled cells show no spinner and stay clickable mid-save
metadata:
  type: project
---

MonthlyScheduleClient auto-cycle fill (first 24h shift → D+4,D+8,...) writes an optimistic `setMatrix` for all `toFill` dates and calls `bulkSetEntries`, but unlike `handleCellSelect`/`handleCellClear` it never adds those `employeeId_date` keys to the `pending` Set.

**Why:** ScheduleMatrix shows the saving spinner via `pending.has(\`${emp.id}_${dateStr}\`)` (ScheduleMatrix.tsx:229). Bulk-filled cells therefore render as already-saved and remain interactive while the server insert is in flight — a second click can race the bulk write.

**How to apply:** When reviewing any new bulk/optimistic path in the schedule grid, verify pending keys are added before the await and removed after (in a finally-style cleanup), matching the single-cell pattern. Same applies to any future multi-cell mutation.
