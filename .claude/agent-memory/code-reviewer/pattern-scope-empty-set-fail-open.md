---
name: pattern-scope-empty-set-fail-open
description: unit-scope filter dropped when scopeUnitIds/effective set is empty, leaking full org; SQL inArray path fails open, in-memory .has() path fails closed
metadata:
  type: project
---

`:read:unit` / `:manage:unit` scoped actions compute `scopeUnitIds` via `getUnitScopeIds` then intersect with a client `orgUnitId` filter. The recurring danger is the EMPTY result case (scoped user with no userOrgUnits, or a client filter fully outside scope → intersection `[]`).

**Two divergent handling styles in the codebase:**
- SQL `inArray` path (employees.ts getEmployees, hr-dashboard.ts getHrDashboardData): guards with `ids.length > 0 ? inArray(...) : undefined`. When the set is empty this yields `undefined` → filter DROPPED → **full org leak (fail-open BUG)**.
- In-memory `.has()` path (annual-leave.ts getAllLeaveBalances/getLeaveCalendarData) and the explicit `if (effectiveUnitIds.length === 0) return []` short-circuit (employee-extra.ts getOrgChildrenData): empty set → every row skipped → returns `[]` → **fail-closed (CORRECT)**.

**Why:** `inArray(col, [])` was being avoided (some drivers error / it's a no-op), so authors fell back to `undefined`, silently removing tenant/scope isolation.

**How to apply:** For any scoped SQL query, when the effective unit-id array is empty AND the user IS scoped, return empty / push `sql\`false\`` — never drop the predicate. The `length > 0 ? inArray : undefined` idiom is the fingerprint to flag. Also: a scoped user selecting an out-of-scope unit must see NOTHING, not everything. See [[convention-org-isolation-fk]], [[pattern-unituser-query-no-org-filter]].
