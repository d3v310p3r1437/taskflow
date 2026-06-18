---
name: pattern-position-snapshot-no-primary
description: Position→user snapshot resolution ignores userOrgUnits.isPrimary, pulling secondary/multi-unit assignments
metadata:
  type: project
---

When resolving a position to its users (meetings addAssignment, and likely other position→user
snapshot paths), the query is `userOrgUnits JOIN orgUnits WHERE positionId = X AND orgUnits.organizationId
AND users.isActive`. It does NOT filter `userOrgUnits.isPrimary = true`.

**Why it matters:** A user can hold the same position in multiple org units (M:N user_org_units), so
a single user may match multiple rows. In meetings the `Map<userId>` dedup + `onConflictDoNothing`
absorb the duplicate, so no broken data — but if any future position-snapshot path inserts without
dedup, it fan-outs. More subtly, ignoring isPrimary means a person holding the position only as a
secondary assignment still gets the assignment, which may not match intent.

**How to apply:** When reviewing position→user resolution, check whether isPrimary should scope it.
Flag as 🔵 (design question) for meetings since dedup protects it; flag higher if no dedup downstream.
Related: [[pattern-position-snapshot-no-active]] (the isActive check, which meetings DOES do correctly).
