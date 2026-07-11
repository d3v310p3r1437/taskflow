---
name: pattern-letters-loadmore-tab-desync
description: LettersListClient load-more offset uses raw items.length; received tab mixes regular+replyThread rows so slice offset drifts from DB paging assumptions; filtered vs loaded desync
metadata:
  type: project
---

LettersListClient (src/app/(app)/(guarded)/letters/_components/LettersListClient.tsx) "load more".

**Offset = full loaded length (correct with fetch-all-slice):** handleLoadMore passes `offset: receivedItems.length` / `sentItems.length`. Because the server does fetch-all-then-slice on the SAME merged/sorted array ([[pattern-letters-fetchall-slice-pagination]]), appending slice[len..len+20] lines up exactly with what's already loaded. Correct AS LONG AS the server array is stable between calls (see tiebreaker gap in the linked memory).

**received tab merges two row-sets before slicing:** regularRows (letters TO me) + replyThreadRows (my letters that got a reply) are concatenated, deduped by id, sorted, THEN sliced. Dedup is by letter id with a seen-set; a letter can only be regular OR reply-thread (sender != recipient), so cross-set dup is impossible — the seen-set is belt-and-suspenders but correct. The React list key is `${id}-${isReplyThread?"reply":"reg"}` which is also unique. No key collision.

**filtered vs load-more interaction (UX gap, not a bug):** search/readFilter filter the CLIENT array, but "load more" and hasMore are driven by the raw loaded count, not the filtered count. With an active search the user may see "Цааш ачаалах" load a page that's entirely filtered out (appears to do nothing). Client-side filter over a server-paged list is inherently leaky here. Minor.

**Tab switch resets search/readFilter but NOT loaded items:** handleTabChange keeps receivedItems/sentItems accumulated (good — no refetch churn) and each tab tracks its own hasMore. Correct, no cross-tab contamination.
