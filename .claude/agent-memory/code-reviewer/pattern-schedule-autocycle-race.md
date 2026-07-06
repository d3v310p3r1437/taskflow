---
name: pattern-schedule-autocycle-race
description: two rapid 24h clicks on different cells of the same employee both compute isFirst24h=true off the same stale matrix → two auto-cycles fire
metadata:
  type: project
---

`handleCellSelect` computes `isFirst24h` off the closure `matrix` snapshot (MonthlyScheduleClient.tsx:125). The per-cell `pending`/`disabled` guard (CellPopover disabled=isPending) only locks the one clicked cell, not the employee row. Two quick 24h clicks on different cells of the same employee, before the first `setScheduleEntry` await resolves, both see no existing 24h entry → both `isFirst24h=true` → two overlapping D+4 cycles fire, and combined with [[pattern-bulk-upsert-overwrites-occupied]] can overwrite the source cells.

**Why:** the single-cell pending Set was designed to prevent double-saving one cell, not to serialize the employee-level auto-cycle decision.

**How to apply:** employee-scoped side effects triggered off a stale client snapshot need an employee-level lock (useRef Set<employeeId> guarding the cycle), not just the per-cell pending guard. Watch for this pattern in any grid where one cell edit triggers a multi-cell cascade.
