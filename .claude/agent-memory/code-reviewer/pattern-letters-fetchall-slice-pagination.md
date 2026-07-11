---
name: pattern-letters-fetchall-slice-pagination
description: getReceivedLetters/getSentLetters fetch ALL rows then JS-slice by offset/limit; no SQL LIMIT, unstable sort tiebreaker, unreadCount only counts loaded page
metadata:
  type: project
---

Letters list pagination (src/server/actions/letters.ts getReceivedLetters/getSentLetters, Phase 2 "load more").

**Fetch-all-then-slice:** both actions query the FULL result set (no SQL LIMIT/OFFSET), build the complete in-memory array, then `.slice(OFFSET, OFFSET+LIMIT)`. `hasMore = full.length > OFFSET+LIMIT`. Offset math is correct and consistent (client passes offset=items.length). Functionally works but every "load more" re-runs the entire query + re-materializes all rows — not true pagination. Acceptable at ~200-user scale, but does not scale and defeats the point of paging.

**Sort tiebreaker gap (real correctness bug):** ordering is `sentAt DESC` only, no secondary key (id). getReceivedLetters has NO SQL orderBy at all (JS sort only); getSentLetters has `orderBy(desc(sentAt))` with no tiebreaker. Two separate calls (page 1 then page 2) can return equal-`sentAt` rows in different physical order → a letter at the page boundary can be duplicated across pages or skipped. Low probability (needs identical sentAt timestamps) but genuine. Fix: add `.orderBy(desc(sentAt), desc(id))` / stable secondary sort, ideally cursor-based like chat (getMessages).

**unreadCount only counts loaded items:** LettersListClient computes `unreadCount` from `receivedItems` (currently-loaded page only), so the tab badge undercounts when unread letters live beyond the first page. Authoritative unread count is `getUnreadLetterCount()` (server, org+userId scoped) — badge should use that, not the paged slice.

**How to apply:** for list actions, prefer cursor pagination with a stable tiebreaker; never derive a global count (unread badge) from a paged slice. See [[pattern-chat-loadmore-cursor-empty-batch]] for the cursor baseline this should mirror.
