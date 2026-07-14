---
name: pattern-feed-media-no-org-guard-on-read
description: feed_post_media/feed_reactions queries filter by postId only (inArray), relying on parent post org-filter for isolation
metadata:
  type: project
---

In `getFeed`/`assembleReactions`/`toggleReaction` (`src/server/actions/feed.ts`) the media, reaction, and comment-count sub-queries filter by `inArray(postId, postIds)` or bare `eq(postId)` with NO `organizationId` predicate of their own. Isolation holds only because `postIds` come from an already-org-filtered `feedPosts` query (getFeed) or a post whose org is verified first (toggleReaction/addComment). This is the same defense-in-depth gap as [[convention-org-isolation-fk]] / [[pattern-recipient-check-missing-org-filter]]: correct today, but child tables carry their own `organizationId` column that is never used as a filter. No cross-tenant leak found.

**How to apply:** 🟡 DiD note only. When a child-table query relies on the parent's org filter, note it but do not rank as leak unless the parent filter can be bypassed.
