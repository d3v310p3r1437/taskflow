---
name: pattern-meeting-recipient-resolution-n-plus-1
description: addAssignment resolves recipients with one DB query PER recipient entry inside a for-loop (N+1); position+user lookups not batched
metadata:
  type: project
---

meetings.ts `addAssignment` (~line 233) doing `for (const r of d.recipients)` and inside the
loop running a DB query per entry: position branch → `selectDistinct userOrgUnits JOIN ...`,
user branch → `select users WHERE id`. If a form posts many recipients this is N round-trips.
Could batch: split recipients into positionIds[]/userIds[], one `inArray` query each.

Scale target is ~200 users / ~10 orgs so impact is bounded, hence 🔵/🟡 not 🔴 — but it is the
same N+1 shape that recurs whenever a server action resolves a client-supplied list by looping.

**RESOLVED (2026-06-22):** addAssignment now batches via two queries (inArray positionIds /
inArray userIds) + a byPosition Map. Dedup correctness note: the rewrite processes ALL positions
first, then ALL users — NOT strict d.recipients order. First-seen winner for a user who appears
both as a position target and a direct-user target is now always the position branch, regardless
of original array order. Harmless for current UI (a user rarely double-targeted) but a behavioral
shift vs the original interleaved loop. Watch for this "batch-by-type changes first-seen order"
trap whenever converting an ordered dedup loop into per-type batches.

**Why:** snapshot resolution was written per-recipient for readability; correctness is fine
(org + isActive checked each time), only efficiency suffers.
**How to apply:** when reviewing any action that loops over a client array and queries DB per
item, flag as N+1 and suggest the split-into-arrays + inArray batch. Related notify loops in the
same file also fire one notify() per target — acceptable since notify is fire-and-forget void.
