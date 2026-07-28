---
name: convention-feed-two-column-layout
description: Feed split into getMainFeed (post only + pinned) + getSidebarFeed (kudos/auto/poll); hydratePosts batch; autoWindow SQL filter
metadata:
  type: project
---

Feed refactored from single stream to 2-column layout (commit on master after e9f49db).

**Server split** (src/server/actions/feed.ts):
- `getMainFeed(cursor?)` → `{ pinned, posts, nextCursor }`. Only `type="post"`. Regular stream filters `isPinned=false`; pinned block queries `isPinned=true` `desc(pinnedAt)` `limit 3`, only on first page (`cursor ? [] : ...`). No duplication between blocks.
- `getSidebarFeed()` → `{ kudos, auto, polls }`. Fetches type kudos/auto/poll, each `SIDEBAR_LIMIT=10`.
- `hydratePosts(rawRows, orgId, userId, moderate)` — shared batch assembler (media/reaction/comment/kudos/poll/medal). N+1-free: postIds derived from org-filtered parent rows, child queries batched via inArray. This is the refactored body of old `getFeed`. Old `getFeed` fully removed, no orphan callers.
- `fetchFeedRows(where, orderByCols, limit)` — shared SELECT+join helper.

**autoWindow SQL** (sidebar auto filter, timezone-safe, PG CURRENT_DATE):
`CASE WHEN autoType IN ('birthday','anniversary') THEN COALESCE(eventDate, createdAt::date) = CURRENT_DATE ELSE COALESCE(eventDate, createdAt::date) >= CURRENT_DATE - 7 END`. Filters only (never deletes). autoType→type mapping: birthday/anniversary eventDate=today (same-day); new_employee/promotion eventDate=creation date (7-day window); badge_tier is type="auto" autoType="badge_tier" eventDate=NULL → COALESCE falls to createdAt (7-day window).

**Compact/readOnly** (KudosCard/AutoCelebrationCard/PollCard `compact` prop; CommentSection `readOnly`): sidebar cards hide NEW-comment input only; existing comments render read-only; reactions + poll voting stay live. CommentSection shows last 5, "N цааш үзэх" expands inline (VISIBLE_COMMENTS=5).

**Why:** UX priority — organize noise (kudos/auto/polls) into a compact sidebar, keep main column for discussion posts.
**How to apply:** Any new feed post subtype must be routed in FeedPageClient.handlePostCreated + included in a sidebar section or main stream. hydratePosts is the single hydration path — extend it, don't add per-row queries. See [[pattern-feed-pin-over-limit-disappears]].
