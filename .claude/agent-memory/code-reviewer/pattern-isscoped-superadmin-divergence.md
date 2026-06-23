---
name: pattern-isscoped-superadmin-divergence
description: ":unit-scope actions compute isScoped differently re super-admin; daily-briefing relies on requireAnyPermission returning input array for super-admin"
metadata:
  type: project
---

`:unit` permission variants (safety:manage:unit, leave:manage:unit, briefing:report:unit) gate full-vs-scoped access via an `isScoped` boolean derived from `requireAnyPermission`'s `grantedKeys`.

Key fact: `requireAnyPermission(keys)` returns `grantedKeys = keys` (the INPUT array) for super-admin, NOT `["*"]`. So `grantedKeys.includes("safety:manage")` is true for super-admin → `isScoped=false` → full access. Correct but subtle.

Two divergent idioms in the codebase:
- leave-rules.ts `resolveRulesScope`: explicit `isScoped = !superAdmin && !grantedKeys.includes(broad) && grantedKeys.includes(unitVariant)` — calls isSuperAdmin() separately.
- daily-briefing.ts: `isScoped = !grantedKeys.includes("safety:manage")` — leans entirely on the input-array behavior for super-admin. Works, but fragile: if requireAnyPermission ever changes to return `["*"]` for super-admin, briefing breaks (isScoped becomes true) while leave-rules stays safe.

**Why:** noted during review of safety:manage:unit / briefing:report:unit rollout (2026-06-23).
**How to apply:** when reviewing new `:unit` actions, confirm the super-admin path; prefer the leave-rules explicit form. Flag reliance on requireAnyPermission's input-array return as a coupling risk, not a bug. Related: [[pattern-permission-not-unit-scoped]], [[pattern-superadmin-org-guard]].
