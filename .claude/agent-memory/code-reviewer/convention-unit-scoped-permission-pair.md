---
name: convention-unit-scoped-permission-pair
description: :unit scoped modules pair broad key + :unit key; super-admin gets BOTH from requireAnyPermission so isUnitScoped must check broad-absent AND unit-present
metadata:
  type: project
---

Modules with unit-scoped access use a permission PAIR: broad (`evaluation:manage`) + scoped (`evaluation:manage:unit`). Seed gives org-admin only the broad key; the `:unit` key is granted to unit managers via a separate role.

`requireAnyPermission([broad, unit])` returns the input array verbatim for super-admin (rbac/index.ts:144) — i.e. super-admin gets BOTH keys. Therefore the scope predicate MUST be `!granted.includes(broad) && granted.includes(unit)` (perf-eval isUnitScoped). A naive `granted.includes(unit)` would wrongly scope-restrict super-admins and broad-key holders. Verified correct in performance-evaluations.ts.

**How to apply:** When reviewing a new `:unit` module, confirm the scope check requires broad-ABSENT (not just unit-present), else super-admin/org-admin get incorrectly narrowed. Related super-admin quirk: [[pattern-isscoped-superadmin-divergence]]. Other `:unit` pairs in seed: hr:read:unit, children:read:unit, leave:read:unit, leave:manage:unit.
