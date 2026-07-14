---
name: pattern-getfeed-child-query-no-org-filter
description: getFeed kudosRecipients + orgValues batch sub-queries filter by inArray(postId/id) only, no own organizationId — relies on parent-post org filter (DiD gap, no leak)
metadata:
  type: project
---

getFeed (feed.ts) Promise.all of 5: media, reactions, commentCount all carry `eq(organizationId, orgId)`, BUT the two kudos sub-queries do NOT:
- kudosRecipients: `.where(inArray(kudosRecipients.postId, kudosPostIds))` — no org filter
- orgValues: `.where(inArray(orgValues.id, distinctValueIds))` — no org filter

Both id-sets derive from pagePosts which IS org-filtered, so no cross-tenant leak in practice. Consistency/DiD gap only — matches recurring feed child-table pattern.

**How to apply:** 🟡 flag for consistency (add eq(organizationId, orgId)), not a leak. Sibling of [[pattern-feed-media-no-org-guard-on-read]].
