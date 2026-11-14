---
name: convention-rbac-catalog-sync
description: Phase 4.1 RBAC catalog single-source + rbac-sync TRANSITIONS model; known hazards (created-this-run trigger, app inserts perms) and D-28/Q-31 residuals
metadata:
  type: project
---

Phase 4.1 (reviewed 2026-11-14, range 84baba3..99676d4): src/lib/rbac/catalog.ts is the single source; scripts/lib/rbac-sync.ts plan/apply (owner conn) used by seed/backfill; createDefaultRolesForOrg reads DEFAULT_ROLES. getAuthContext() React-cached; resolveScope/usersInUnits in src/server/queries/scope.ts (Q-31: every membership).

Verified secure/OK (do NOT re-flag): idempotency, retired-key deletion (no code refs), org-admin gains only 4 Q-21/D-17 keys + D-28 report keys, requirePermission/requireAnyPermission semantics, TASK-004/005, OKR-004, tsc clean.

Open at review time:
- TRANSITIONS fire only when the key is *created in this run*; createDefaultRolesForOrg (app, org creation) and seed-test now INSERT catalog permissions → if either runs before backfill, custom roles (e.g. "Нэгжийн удирдлага", any role with organizations:update) silently never get the transition keys. Default roles are re-filled by rule 3 so they are safe.
- Rule 3 re-adds default-role keys every run (admin removals on org-admin/HR undone); also creates HR + "Ажилтан" roles in every existing org (new).
- EVAL-008 partial: initiateEvaluation (performance-evaluations.ts ~L311) still isPrimary=true while list uses any membership.
- Residual hr:read scope borrow: OKR report (okr.ts ~L1078) + sidebar /okr/report, /kpi/report nav still hr:read/hr:read:unit not kpi:read(:unit).
- meeting:assign cleanup lives only in seed.ts, not RETIRED_PERMISSION_KEYS.

**How to apply:** when new permission keys or transitions appear, check every code path that inserts into `permissions` vs the "created" trigger; when a module moves to Q-31 any-membership, grep the same file for leftover `isPrimary, true` scope checks.
Related: [[convention-unit-scoped-permission-pair]], [[pattern-unit-scope-no-primary-excluded]]
