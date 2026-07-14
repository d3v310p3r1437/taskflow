---
name: convention-feed-poll-secure-baseline
description: Feed Phase 3 poll model — org-scoped, anonymous voters stripped server-side, multi-choice UNIQUE(poll,user,option), expiry+vote-change server-side
metadata:
  type: project
---

Feed Phase 3 polls (src/server/actions/feed-poll.ts, feed.ts assemblePollData, db/schema/feed.ts) reviewed as SECURE baseline — do NOT re-flag these:

- **Org isolation:** votePoll checks `poll.organizationId !== orgId`; assemblePollData filters `eq(feedPolls.organizationId, orgId)`. Options re-validated against pollId.
- **Anonymous privacy:** when `poll.isAnonymous`, `voters: []` is returned server-side in assemblePollData (not just hidden in PollCard). Voter identities never leave the server.
- **Multi-choice UNIQUE:** `feed_poll_votes_unique_idx` = (pollId, userId, optionId) — correctly allows N rows per user for multi-choice. votePoll does delete-all-then-insert in a tx + onConflictDoNothing.
- **Expiry:** votePoll rejects when `poll.closesAt && poll.closesAt <= now` (server-side). Single-choice enforces optionIds.length<=1.
- **authorId=null delete:** feed.ts deletePost — `isAuthor = post.authorId !== null && === session`; null-author (auto) posts require `feed:moderate`. Correct.
- **N+1:** getFeed batches everything via Promise.all; assemblePollData does 3 fixed queries regardless of poll count.

**Known minor gap:** createPoll optimistic return sets `poll.id=""` and option ids `opt-N`; voting before a getFeed refresh calls votePoll("") → fails. Self-heals on reload.
