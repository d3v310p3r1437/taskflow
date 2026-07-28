---
name: pattern-getfeed-child-query-no-org-filter
description: RESOLVED for kudos+values in hydratePosts (org filter added); assemblePollData options/votes still DiD-only
metadata:
  type: project
---

**RESOLVED in 2-column refactor** ([[convention-feed-two-column-layout]]): the old `getFeed` was split into `hydratePosts`, and the two previously-unfiltered kudos sub-queries NOW carry the org filter:
- kudosRecipients: `.where(and(inArray(...postId, kudosPostIds), eq(kudosRecipients.organizationId, orgId)))` ✅
- orgValues: `.where(and(inArray(...id, distinctValueIds), eq(orgValues.organizationId, orgId)))` ✅

**Still DiD-only (no own org filter):** `assemblePollData` optionRows (`feedPollOptions`) and voteRows (`feedPollVotes`) filter by `inArray(pollId, pollIds)` only. pollIds derive from org-filtered `feedPolls` (pollMeta carries `eq(feedPolls.organizationId, orgId)`), so no cross-tenant leak. Consistency gap only — matches recurring feed child-table pattern [[pattern-feed-media-no-org-guard-on-read]]. 🔵 not 🟡.
