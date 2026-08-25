---
name: convention-no-access-central-gate
description: (app)/layout hasNoAccess central gate — zero-permission users get NoAccessScreen before quiz-taker/compliance gates
metadata:
  type: project
---

`(app)/layout.tsx` runs `hasNoAccess(permissions)` (src/lib/no-access-guard.ts) BEFORE
quiz-taker + compliance gates. `hasNoAccess = permissions.length === 0`.

- super-admin `["*"]` (len 1) and quiz-taker `["quiz:take"]` (len 1) are NOT no-access.
- Zero-permission (session exists, no roles assigned) → returns `<NoAccessScreen />`
  (src/components/shared/NoAccessScreen.tsx), fully replacing sidebar/header/children.
- Same central-enforcement model as [[convention-quiz-taker-gate]] and compliance gate.

**Why:** brand-new users with no role should see one "Админтай холбогдоно уу" screen,
not a broken empty shell. Gate order: session → hasNoAccess (hard stop) → quiz-taker → compliance.
**How to apply:** UI-only gate; server actions still enforce their own requirePermission.
Zero-perm users are fully locked out of /my-profile etc. by design (only sign-out).
NoAccessScreen uses `bg-warning/10`/`text-warning` — those tokens now exist in globals.css (verified). Do NOT re-flag as missing.
