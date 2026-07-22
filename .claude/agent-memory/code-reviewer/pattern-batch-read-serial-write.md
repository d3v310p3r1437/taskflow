---
name: pattern-batch-read-serial-write
description: Batch-read resolvers write back with a per-row UPDATE loop; reads are N+1-free but writes are not
metadata:
  type: project
---

Recurring shape in compute/recompute engines: reads are carefully batched (query count
independent of user count) but the write-back is a serial `for (const u of updates) await
tx.update(...)` — one UPDATE statement per changed row.

**Why:** Bulk inserts use `.values([...])` (batched), but per-row UPDATEs with different
SET values are written in a loop. Fine at steady state because change-detection guards
skip unchanged rows; bites on first-run / after-config-change recompute when many rows
change (e.g. badges: 200 users × N defs).

**How to apply:** When reviewing a *Batch/compute engine, check the write path separately
from the read path. Reads batched ≠ writes batched. For large recompute flag as Warning
(consider CASE-based bulk UPDATE or chunking). First seen: src/lib/badges/compute.ts
(computeBadgesForUsers updates loop). Related: [[convention-badges-module-baseline]],
[[pattern-kpi-report-n-plus-1]].
