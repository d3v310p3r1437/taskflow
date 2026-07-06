---
name: pattern-bulk-upsert-overwrites-occupied
description: bulkSetEntries uses onConflictDoUpdate, so auto-cycle fill can overwrite an already-occupied cell if the client-side toFill filter is stale (race/other tab)
metadata:
  type: project
---

`bulkSetEntries` (server/actions/monthly-schedule.ts:648) upserts every row with `onConflictDoUpdate`. The auto-cycle fill only avoids occupied cells via the CLIENT filter `!empExistingEntries[d]` (MonthlyScheduleClient.tsx:165), which reads a stale `matrix` snapshot. If a cell was filled between the source-click and the cycle (race, other tab, or the two-cycle race), the bulk write silently overwrites the existing entry — contradicting the "auto-fill skips occupied cells, never a trap" intent.

**Why:** auto-fill is supposed to only populate empty cells; overwrite is not the manual-edit path (that's `setScheduleEntry`, correctly onConflictDoUpdate).

**How to apply:** auto/bulk fill paths that mean "only if empty" must use `onConflictDoNothing` server-side, not rely on a client filter alone. Manual single-cell writes keep onConflictDoUpdate. Distinguish the two intents when reviewing any new bulk grid write.
