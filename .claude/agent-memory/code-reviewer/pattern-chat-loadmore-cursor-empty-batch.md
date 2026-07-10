---
name: pattern-chat-loadmore-cursor-empty-batch
description: getMessages cursor pagination is sound (session org, membership, cursor NaN-validated, hasMore via PAGE+1). loadMore only advances cursor when messages.length>0 so empty batch can't loop; anchor cleared on empty-batch caveat
metadata:
  type: project
---

`getMessages(conversationId, cursor?)` in server/actions/chat.ts (~314) — reviewed secure baseline:
- membership + org checked via innerJoin conversations on organizationId (from session getSessionOrgId, NOT client) + isNull(deletedAt) + conversationMembers.userId===session user. Fail-closed "Энэ чатад хандах эрхгүй."
- cursor validated: `new Date(cursor)`, rejects `isNaN(getTime())` → "Буруу cursor утга." Good.
- Pagination: `lt(createdAt, cursorDate)` + `desc` + `limit PAGE+1` (31); hasMore = rows.length>PAGE; slice(0,PAGE).reverse() → ascending. Correct.
- `messages[0].createdAt` after reverse = OLDEST of the page = correct next cursor.
- Empty batch: server returns `{messages:[], hasMore:false}` when slice empty. Client loadMore only sets `cursorRef = messages[0].createdAt` when `messages.length>0`, so cursor never advances to undefined and can't loop. hasMore=false from server stops further loads. Correct.

**Caveat (MessageArea/MiniChatWindow):** if loadMore returns an empty batch, `anchorScrollHeight` was already armed in onScroll/doLoadMore. MiniChatWindow's doLoadMore success path still runs `useEffect([messages])` — but messages ref is unchanged (prepend of []), so the effect may NOT re-run → anchor stays non-null → blocks all future loadMore (guard `anchor===null` fails forever). ChatClient path: setMessages(prev=>[...[], ...prev]) is a new array ref so effect runs and clears anchor. **Empty-batch + no-new-array = stuck anchor is the latent risk in MiniChatWindow.** In practice hasMore=false also arrives so onScroll's `hasMore` guard blocks anyway; only matters if server ever returns messages:[] with hasMore:true (shouldn't).

**How to apply:** Do NOT flag getMessages auth/cursor as insecure — it's a validated-secure baseline. DO note the empty-batch stuck-anchor edge only if hasMore/messages can desync. See [[pattern-chat-infinite-scroll-anchor]] [[convention-chat-per-user-emitter-broadcast]].
