---
name: pattern-chat-loadmore-no-cancel-flag
description: chat loadMore async has no cancelled-flag; ChatClient.loadMore and MiniChatWindow.doLoadMore call setState after await with no unmount/conv-change guard → stale set / cross-conversation contamination risk
metadata:
  type: project
---

Chat pagination `loadMore` awaits getMessages then calls setMessages/setLoadingMore/setHasMore with no cancellation guard.

- **ChatClient.tsx loadMore (~228)**: captures `convId = selectedIdRef.current` before await but on resolve does `setMessages((prev) => [...result.data.messages, ...prev])` WITHOUT re-checking that selectedId is still convId. If user switches conversation mid-flight, the older-page result prepends onto the NEW conversation's messages. selectConversation resets messages=[] but an in-flight loadMore that resolves after the switch is not cancelled → cross-conversation message contamination. cursorRef also gets overwritten with the wrong conversation's cursor.
- **MiniChatWindow.tsx doLoadMore (~159)**: mount effect uses a `cancelled` flag for the INITIAL load, but doLoadMore has NO such flag. After unmount (window closed/evicted) the resolve still calls setMessages/setLoadingMore → React "setState on unmounted" style stale update. conversationId is fixed per mini-window instance so no cross-conv issue, but unmount race remains.

**How to apply:** 🟡 Flag when reviewing. Fix = capture a local `cancelled`/`reqConvId` and bail on resolve if selectedIdRef.current !== captured id (ChatClient) or if unmounted (MiniChatWindow). Related: initial load in MiniChatWindow already does this correctly, loadMore just wasn't given the same treatment. See [[pattern-chat-infinite-scroll-anchor]].
