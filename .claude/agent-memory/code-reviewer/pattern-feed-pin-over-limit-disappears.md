---
name: pattern-feed-pin-over-limit-disappears
description: pinFeedPost count-check + update not atomic; over-3 pin makes a post vanish (regular stream excludes pinned, pinned block limits to 3)
metadata:
  type: feedback
---

`pinFeedPost` (src/server/actions/feed.ts) enforces MAX_PINNED=3 via SELECT count(*) THEN separate UPDATE — not in a transaction, no row lock.

**Why it's worse than cosmetic:** getMainFeed's regular stream filters `isPinned=false`, and the pinned block is `limit 3`. So if a TOCTOU race pins a 4th post, that oldest-pinnedAt post is excluded from the regular stream AND falls outside the top-3 pinned block → it disappears from the feed entirely until unpinned. Not just "one too many pinned."

**How to apply:** Flag as 🟡. Suggest wrapping count-check + UPDATE in `db.transaction()` with a conditional update guarded by `(SELECT count ... ) < 3`, or a partial unique/exclusion approach. Low likelihood at TaskFlow scale (~few moderators) but the disappear-consequence makes it more than 🔵. The good parts of pin/unpin (org-scope guard `post.organizationId !== orgId`, `feed:moderate` check reject-if-absent, `type="post"`-only, soft-delete-aware count, audit log `feed_post.pinned`/`.unpinned` fire-and-forget) are all correct — do NOT re-flag those.
