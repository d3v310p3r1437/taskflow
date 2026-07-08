---
name: pattern-insertafter-findindex-failsafe
description: positions placeInGroup/normalizeGroup org-scope siblings query + findIndex(-1)→append fail-safe; no insertAfter group-membership validation
metadata:
  type: project
---

Positions module sort_order logic (src/server/actions/positions.ts).

placeInGroup + normalizeGroup both fetch siblings with `eq(organizationId, orgId)` AND the orgUnit predicate (`eq(orgUnitId)` or `isNull`), then rewrite ALL siblings' sortOrder to compact 0,1,2,... So gaps/dups on input are self-healing; output always compact.

**Why (the key security property):** insertAfter UUID is NOT validated against the group. A cross-org or cross-orgUnit UUID simply isn't found by `findIndex` → returns -1 → targetIdx=length → silently "append last". This makes cross-tenant mutation impossible (query is org-scoped), so a bad insertAfter is a UX bug (wrong placement, no error) NOT a data-integrity/leak bug.

**How to apply:** When reviewing changes here, do NOT flag "insertAfter unvalidated" as a security bug — the org-scoped siblings query + findIndex fail-safe already contains it. Two real (minor) gaps to watch:
- updatePosition line ~233: `if (insertAfterVal)` skips ALL reorder when insertAfter empty; if orgUnitId ALSO changed in that same call, old group won't normalize + new group keeps stale sortOrder → cross-group dup. Form always sends "last" on unit-switch (PositionForm useRef reset), so only reachable via direct FormData call.
- Silent "append last" on bad UUID means user can save a placement different from intent with no feedback.

Related: [[convention-org-isolation-fk]] (there client FK ids ARE trusted and need org-revalidate; here the fail-safe makes validation non-load-bearing for security — different resolution).
