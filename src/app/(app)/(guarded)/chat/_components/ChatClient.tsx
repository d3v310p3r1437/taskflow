"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import type { ChatSSEPayload } from "@/hooks/use-chat-sse";
import { useChatContext } from "@/components/chat/ChatProvider";
import { ConversationList } from "./ConversationList";
import { MessageArea } from "./MessageArea";
import {
  getOrCreateDirectConversation,
  getMyConversations,
  markAsRead,
  getMessages,
} from "@/server/actions/chat";
import type { ConversationListItem, MessageItem, OrgUserForChat } from "@/server/actions/chat";

export type TypingUser = { userId: string; name: string };

interface Props {
  initialConversations: ConversationListItem[];
  currentUserId: string;
  orgUsers: OrgUserForChat[];
  /** Мэдэгдлийн холбоос (/chat?c=…) — тухайн харилцааг шууд нээнэ (CHAT-006). */
  initialSelectedId?: string | null;
}

export function ChatClient({ initialConversations, currentUserId, orgUsers, initialSelectedId = null }: Props) {
  const { conversations, setConversations, subscribeSSE } = useChatContext();

  const [selectedId,        setSelectedId]        = useState<string | null>(null);
  const [messages,          setMessages]          = useState<MessageItem[]>([]);
  const [loadingMsgs,       setLoadingMsgs]       = useState(false);
  const [hasMore,           setHasMore]           = useState(false);
  const [loadingMore,       setLoadingMore]       = useState(false);
  const [typingUsers,       setTypingUsers]       = useState<TypingUser[]>([]);
  const [otherMemberReads,  setOtherMemberReads]  = useState<Record<string, string | null>>({});

  const selectedIdRef  = useRef(selectedId);
  selectedIdRef.current = selectedId;
  const cursorRef      = useRef<string | null>(null);

  // Per-user typing timers: userId → clearTimeout handle
  const typingTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

  // Seed the provider with SSR-fetched conversations on first mount (fast path for /chat page).
  // Only applies when provider hasn't loaded yet (conversations.length === 0); if the user
  // navigated away and back the provider already has SSE-updated data — don't overwrite it.
  const seededRef = useRef(false);
  useEffect(() => {
    if (!seededRef.current && conversations.length === 0 && initialConversations.length > 0) {
      seededRef.current = true;
      setConversations(initialConversations);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── SSE event handler ──────────────────────────────────────────────
  // Conversation-list updates (unread, ordering, removal) are owned by ChatProvider.
  // Here we handle only message-level and selected-conversation state.
  const handleSSEEvent = useCallback((payload: ChatSSEPayload) => {
    switch (payload.type) {
      case "new_message": {
        if (payload.conversationId !== selectedIdRef.current) break;
        setMessages((prev) => {
          if (prev.some((m) => m.id === payload.message.id)) return prev;
          return [...prev, payload.message];
        });
        // Clear typing indicator for the sender
        const senderId = payload.message.senderId;
        const timer = typingTimers.current.get(senderId);
        if (timer) {
          clearTimeout(timer);
          typingTimers.current.delete(senderId);
        }
        setTypingUsers((prev) => prev.filter((u) => u.userId !== senderId));
        // Zero unread only when tab is visible — don't mark as read if user is in another tab
        if (!document.hidden) {
          setConversations((prev) =>
            prev.map((c) =>
              c.id === payload.conversationId ? { ...c, unreadCount: 0 } : c
            )
          );
        }
        break;
      }

      case "reaction_update": {
        if (payload.conversationId === selectedIdRef.current) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m
            )
          );
        }
        break;
      }

      case "message_edited": {
        if (payload.conversationId === selectedIdRef.current) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === payload.messageId
                ? { ...m, content: payload.content, editedAt: payload.editedAt }
                : m
            )
          );
        }
        break;
      }

      case "message_deleted": {
        if (payload.conversationId === selectedIdRef.current) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === payload.messageId
                ? {
                    ...m,
                    deletedAt: new Date().toISOString(),
                    content: "",
                    editedAt: null,
                    attachments: [],
                    reactions: [],
                  }
                : m
            )
          );
        }
        break;
      }

      case "typing": {
        if (payload.conversationId !== selectedIdRef.current) break;
        if (payload.userId === currentUserId) break;
        const name = `${payload.lastName} ${payload.firstName}`;
        const uid  = payload.userId;
        setTypingUsers((prev) => {
          if (prev.some((u) => u.userId === uid)) return prev;
          return [...prev, { userId: uid, name }];
        });
        const existing = typingTimers.current.get(uid);
        if (existing) clearTimeout(existing);
        typingTimers.current.set(uid, setTimeout(() => {
          setTypingUsers((prev) => prev.filter((u) => u.userId !== uid));
          typingTimers.current.delete(uid);
        }, 4000));
        break;
      }

      case "member_removed": {
        if (
          payload.userId === currentUserId &&
          selectedIdRef.current === payload.conversationId
        ) {
          setSelectedId(null);
          setMessages([]);
        }
        break;
      }

      case "conversation_deleted": {
        if (selectedIdRef.current === payload.conversationId) {
          setSelectedId(null);
          setMessages([]);
          toast.info("Групп устгагдлаа.");
        }
        break;
      }

      case "read_receipt": {
        if (payload.conversationId === selectedIdRef.current) {
          setOtherMemberReads((prev) => ({ ...prev, [payload.userId]: payload.lastReadAt }));
        }
        break;
      }

      // conversation_created, group_updated, member_added — handled by ChatProvider
    }
  }, [currentUserId, setConversations]);

  // Subscribe to the provider's global SSE (no second connection)
  useEffect(() => {
    return subscribeSSE(handleSSEEvent);
  }, [subscribeSSE, handleSSEEvent]);

  // When the tab becomes visible again while a conversation is open, clear its unread count
  useEffect(() => {
    function onVisibilityChange() {
      if (document.hidden || !selectedIdRef.current) return;
      void markAsRead(selectedIdRef.current);
      setConversations((prev) =>
        prev.map((c) =>
          c.id === selectedIdRef.current ? { ...c, unreadCount: 0 } : c
        )
      );
    }
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [setConversations]);

  // ── Select conversation ────────────────────────────────────────────
  const selectConversation = useCallback(async (convId: string) => {
    setSelectedId(convId);
    setLoadingMsgs(true);
    setMessages([]);
    setHasMore(false);
    setLoadingMore(false);
    setTypingUsers([]);
    cursorRef.current = null;

    for (const timer of typingTimers.current.values()) clearTimeout(timer);
    typingTimers.current.clear();

    const result = await getMessages(convId);
    setLoadingMsgs(false);

    if (result.ok) {
      setMessages(result.data.messages);
      setHasMore(result.data.hasMore);
      setOtherMemberReads(result.data.memberLastReadAt);
      cursorRef.current = result.data.messages[0]?.createdAt ?? null;
    } else {
      toast.error(result.error);
    }

    void markAsRead(convId);
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
    );
  }, [setConversations]);

  // Мэдэгдлээс ирсэн бол (/chat?c=…) тухайн харилцааг нэг удаа нээнэ.
  const openedInitial = useRef(false);
  useEffect(() => {
    if (openedInitial.current || !initialSelectedId) return;
    openedInitial.current = true;
    void selectConversation(initialSelectedId);
  }, [initialSelectedId, selectConversation]);

  const loadMore = useCallback(async () => {
    if (!selectedIdRef.current || !cursorRef.current || loadingMore || !hasMore) return;
    setLoadingMore(true);
    const convId = selectedIdRef.current;
    const cursor = cursorRef.current;
    const result = await getMessages(convId, cursor);
    // Bail if user switched conversations while request was in-flight
    if (selectedIdRef.current !== convId) return;
    setLoadingMore(false);
    if (result.ok) {
      setMessages((prev) => [...result.data.messages, ...prev]);
      setHasMore(result.data.hasMore);
      if (result.data.messages.length > 0) {
        cursorRef.current = result.data.messages[0].createdAt;
      }
    } else {
      toast.error(result.error);
    }
  }, [loadingMore, hasMore]);

  // ── Open / create direct conversation ─────────────────────────────
  const openDirect = useCallback(async (otherUserId: string) => {
    const otherUser = orgUsers.find((u) => u.id === otherUserId);
    const result = await getOrCreateDirectConversation(otherUserId);
    if (!result.ok) { toast.error(result.error); return; }

    const { conversationId, isNew } = result.data;

    if (isNew && otherUser) {
      const newConv: ConversationListItem = {
        id:          conversationId,
        type:        "direct",
        name:        null,
        otherUser:   { id: otherUser.id, firstName: otherUser.firstName, lastName: otherUser.lastName, avatarUrl: otherUser.avatarUrl, tierColor: otherUser.tierColor, tierIcon: otherUser.tierIcon },
        lastMessage: null,
        unreadCount: 0,
        updatedAt:   new Date().toISOString(),
      };
      setConversations((prev) =>
        prev.some((c) => c.id === conversationId) ? prev : [newConv, ...prev]
      );
    }

    await selectConversation(conversationId);
  }, [orgUsers, selectConversation, setConversations]);

  // ── Group created ──────────────────────────────────────────────────
  const onGroupCreated = useCallback(async (conversationId: string) => {
    const result = await getMyConversations();
    if (result.ok) setConversations(result.data);
    await selectConversation(conversationId);
  }, [selectConversation, setConversations]);

  // ── Optimistic message send ────────────────────────────────────────
  const onMessageSent = useCallback((msg: MessageItem) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
    setConversations((prev) =>
      prev.map((c) =>
        c.id === selectedIdRef.current
          ? {
              ...c,
              lastMessage: { content: msg.content, type: msg.type, createdAt: msg.createdAt, senderId: msg.senderId },
              updatedAt: msg.createdAt,
            }
          : c
      )
    );
  }, [setConversations]);

  // ── Conversation removed (leave / delete from UI) ─────────────────
  const onConversationRemoved = useCallback(() => {
    if (selectedIdRef.current) {
      setConversations((prev) => prev.filter((c) => c.id !== selectedIdRef.current));
      setSelectedId(null);
      setMessages([]);
    }
  }, [setConversations]);

  // ── Group name updated (from GroupInfoModal) ───────────────────────
  const onGroupNameUpdated = useCallback((convId: string, name: string) => {
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, name } : c))
    );
  }, [setConversations]);

  const selectedConversation = conversations.find((c) => c.id === selectedId) ?? null;

  return (
    <div className="flex h-full overflow-hidden">
      <ConversationList
        conversations={conversations}
        selectedId={selectedId}
        onSelect={selectConversation}
        currentUserId={currentUserId}
        orgUsers={orgUsers}
        onStartDirect={openDirect}
        onGroupCreated={onGroupCreated}
        hiddenOnMobile={!!selectedId}
      />
      <MessageArea
        conversationId={selectedId}
        conversation={selectedConversation}
        messages={messages}
        loading={loadingMsgs}
        hasMore={hasMore}
        loadingMore={loadingMore}
        onLoadMore={loadMore}
        currentUserId={currentUserId}
        orgUsers={orgUsers}
        typingUsers={typingUsers}
        otherMemberReads={otherMemberReads}
        onMessageSent={onMessageSent}
        onConversationLeft={onConversationRemoved}
        onConversationDeleted={onConversationRemoved}
        onGroupNameUpdated={onGroupNameUpdated}
        onBack={() => setSelectedId(null)}
      />
    </div>
  );
}
