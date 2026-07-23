---
name: convention-badges-phase2-baseline
description: Badges (Цол) Үе 2 — opt-out/featured/ring/feed-announce baseline; what is secure vs the announce concurrency gap
metadata:
  type: project
---

Badges Үе 2 review baseline (2026-07-23). Adds user_badge_settings table
(userId PK, organizationId, featuredBadgeId, badgesVisible default true),
badge_history.announcedAt column, shared UserAvatar (tier ring), feed auto-announce.

**Secure — do NOT re-flag:**
- Opt-out enforced at all 3 layers: resolveFeaturedTiers (badgesVisible=false → no ring),
  getUserBadges (returns [] on opt-out), announceBadgeTiers (badgesVisible=false → no post).
- All 3 settings mutations (setFeaturedBadge/toggleBadgesVisible/setBadgeHidden) use
  session userId only — never a client-supplied userId. Cannot edit another user's settings.
- setFeaturedBadge validates ownership + employeeBadges.isHidden=false + badgeDefinitions.isActive.
- setBadgeHidden clears featuredBadgeId if the hidden badge was featured.
- getUserBadges respects BOTH opt-out AND per-badge isHidden (buildBadgeItems includeHidden:false).
- resolveFeaturedTiers (src/lib/badges/featured.ts) is BATCH: exactly 2 queries regardless of
  user count. Feed/chat(getMyConversations)/HR page each call it ONCE. No N+1.
- featured fallback correct: inactive/hidden/removed featured badge → find() undefined →
  falls back to highest tierLevel (tie → lowest sortOrder). Never errors.
- Colors: all CSS var tokens (badgeTiers.color = "var(--badge-*)", var(--muted), var(--border));
  UserAvatar ring, MyBadgesSection, hero rings — NO inline hex.
- Backfill script (scripts/backfill-badge-announced.ts) idempotent: WHERE announcedAt IS NULL,
  sets announcedAt=awardedAt. One-time-run ordering risk documented in header comment.
- metrics.ts getTenureBatch now UNION ALL employment_history(is_internal) + employee_appointments,
  both org-filtered + parameterized (no SQLi). employee_id = profile.id in BOTH tables — id
  semantics unchanged from Үе 1 (resolver keyed by profile id, same as before). Not a bug.

**Open items flagged:**
- 🟡 announceBadgeTiers (badges-auto.ts) NOT atomic + concurrency race → DUPLICATE feed posts.
  Sequence select(announcedAt IS NULL) → per-row insert feedPosts → bulk update announcedAt is
  not in a transaction. Dedup relies SOLELY on announcedAt because eventDate=null bypasses the
  feed_auto_posts_dedup_idx unique index (PG treats NULL as distinct — confirmed intentional but
  it removes the DB safety net). checkBadgesDaily in-memory guard is per-process AND the
  cache check/set straddles an await (CURRENT_DATE query) → two simultaneous first-of-day
  requests in ONE process both proceed. Multi-instance makes it worse. Fix: claim atomically —
  `UPDATE badge_history SET announcedAt=now() WHERE announcedAt IS NULL ... RETURNING` then insert
  for returned rows, or wrap insert+update in db.transaction(). Same class as
  [[pattern-feed-auto-tz-mix-duplicate]].
- 🔵 announceBadgeTiers marks opt-out/inactive rows announced permanently (flood-prevention by
  design) → user who opts out then back in never gets celebration for tiers earned while out.
- 🔵 Per-row serial insert loop (≤200) in announce — [[pattern-batch-read-serial-write]].
- 🔵 DiD: resolveFeaturedTiers settings query + getUserBadges visibility query filter by userId
  only (no organizationId). Safe because userId is globally unique + employeeBadges is org-filtered.
