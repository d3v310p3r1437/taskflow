---
name: convention-badges-module-baseline
description: Badges (Цол) module Үе 1 — org-iso/permission/tier-non-decrease/lifetime-metric baseline; what is secure vs open
metadata:
  type: project
---

Badges (Цол) module Үе 1 review baseline (2026-07-22). 4 tables: badge_definitions,
badge_tiers, employee_badges, badge_history.

**Secure — do NOT re-flag:**
- Org isolation solid: every query/mutate in src/server/actions/badges.ts, compute.ts,
  metrics.ts, checkBadgesDaily filters organizationId from session (getSessionOrgId /
  layout userRow.organizationId). No action takes a client orgId.
- All 8 badge actions call requirePermission("badge:manage"). Page double-checks perms.
- key/metricSource/autoMetric NOT editable: defUpdateSchema only name/desc/icon/isActive.
- createBadgeDefinition forces metricSource="manual", autoMetric=null, random key.
- Tier non-decrease: compute Math.max(existing,newTier); awardManualBadge GREATEST upsert.
- badge_history: UNIQUE(user,badge,tier)+onConflictDoNothing; addHistory range
  fromTier+1..toTier so no dup insert.
- Metrics LIFETIME (no period filter) — deliberately distinct from KPI resolver.
- BATCH resolver (metrics.ts buildUsersMetricResolver): query count = # sources (≤~13),
  independent of user count. No DB call inside the per-user/per-def loop.
- inArray always guarded by `if (ids.length===0) return`.
- fail-safe: metric null → skip (no award, no touch of existing).
- Compute only isActive auto defs; deactivated badge stops new awards, keeps existing.
- Seed idempotent: UNIQUE(org,key)+onConflictDoNothing. Single source BADGE_SEED in
  src/lib/badges/seed-data.ts — seed.ts(lib), scripts/seed-badges.ts, scripts/seed.ts
  all import it (no divergence).
- Colors via --badge-bronze/silver/gold/diamond tokens (globals.css light+dark), inline
  `style={{backgroundColor: "var(--badge-*)"}}` — acceptable, no hex.
- awardManualBadge fully guarded: perm + badge-org + manual + tier-exists + target-org.

**Open items flagged (Warning/Nit):**
- Compute write-path N+1: `for (const u of updates) await tx.update(...)` — one UPDATE
  per changed badge. Reads batched, writes not. Recompute after threshold change on
  200 users × N badges → many UPDATEs in one tx. Steady-state few (change-detection
  guards). See [[pattern-batch-read-serial-write]].
- checkBadgesDaily awaited in layout Promise.all → first request of the day blocks on
  full-org compute before render (same pattern as [[pattern-feed-auto-tz-mix-duplicate]]
  feed-auto). Cache set BEFORE compute (good, no stampede); but on throw cache stays set
  → no retry until tomorrow/restart.
- awardManualBadge tier lookup lacks explicit organizationId filter (safe via
  badgeId already org-checked); DiD nit.
- Org creation (organizations.ts createOrg) seeds unitTypes/roles/holidays/badges as
  sequential awaits NOT in a transaction — pre-existing pattern, badges just follows it.
