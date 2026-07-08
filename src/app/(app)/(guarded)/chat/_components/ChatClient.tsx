"use client";

import { useState, useCallback, useTransition, useRef } from "react";
import { toast } from "sonner";
import { useChatSSE, type ChatSSEPayload } from "@/hooks/use-chat-sse";
import { ConversationList } from "./ConversationList";
import { MessageArea } from "./MessageArea";
import {
  getOrCreateDirectConversation,
  getMyConversations,
  markAsRead,
  getMessages,
} from "@/server/actions/chat";
import type { ConversationListItem, MessageItem, OrgUserForChat } from "@/server/actions/chat";

interface Props {
  initialConversations: ConversationListItem[];
  currentUserId: string;
  orgUsers: OrgUserForChat[];
}

export function ChatClient({ initialConversations, currentUserId, orgUsers }: Props) {
  const [conversations, setConversations] = useState(initialConversations);
  const [selectedId,    setSelectedId]    = useState<string | null>(null);
  const [messages,      setMessages]      = useState<MessageItem[]>([]);
  const [loadingMsgs,   setLoadingMsgs]   = useState(false);
  const [,              startTransition]  = useTransition();

  // Refs for non-stale access inside SSE callback
  const selectedIdRef    = useRef(selectedId);
  selectedIdRef.current  = selectedId;
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  // ── SSE event handler ──────────────────────────────────────────────
  const handleSSEEvent = useCallback((payload: ChatSSEPayload) => {
    if (payload.type !== "new_message") return;

    const currentSelected = selectedIdRef.current;
    const known = conversationsRef.current.some((c) => c.id === payload.conversationId);

    if (!known) {
      // New conversation started by another user — refresh list
      startTransition(async () => {
        const result = await getMyConversations();
        if (result.ok) setConversations(result.data);
      });
      return;
    }

    // Update conversation list (move to top, update last message, maybe increment unread)
    setConversations((prev) => {
      const idx = prev.findIndex((c) => c.id === payload.conversationId);
      if (idx === -1) return prev;
      const updated = [...prev];
      const conv    = {
        ...updated[idx],
        lastMessage: payload.lastMessage,
        updatedAt:   new Date().toISOString(),
        unreadCount:
          payload.conversationId === currentSelected
            ? 0
            : (updated[idx].unreadCount ?? 0) + 1,
      };
      updated.splice(idx, 1);
      return [conv, ...updated];
    });

    // Append to messages if this is the active conversation
    if (payload.conversationId === currentSelected) {
      setMessages((prev) => {
        // Deduplicate — optimistic insert may have already added it
        if (prev.some((m) => m.id === payload.message.id)) return prev;
        return [...prev, payload.message];
      });
    }
  }, []); // no deps — uses refs

  useChatSSE(handleSSEEvent);

  // ── Select conversation ────────────────────────────────────────────
  const selectConversation = useCallback(async (convId: string) => {
    setSelectedId(convId);
    setLoadingMsgs(true);
    setMessages([]);

    const result = await getMessages(convId);
    setLoadingMsgs(false);

    if (result.ok) {
      setMessages(result.data.messages);
    } else {
      toast.error(result.error);
    }

    void markAsRead(convId);
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
    );
  }, []);

  // ── Open / create direct conversation ────────────────────────────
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
        otherUser:   { id: otherUser.id, firstName: otherUser.firstName, lastName: otherUser.lastName, avatarUrl: otherUser.avatarUrl },
        lastMessage: null,
        unreadCount: 0,
        updatedAt:   new Date().toISOString(),
      };
      setConversations((prev) =>
        prev.some((c) => c.id === conversationId) ? prev : [newConv, ...prev]
      );
    }

    await selectConversation(conversationId);
  }, [orgUsers, selectConversation]);

  // ── Optimistic message send ───────────────────────────────────────
  const onMessageSent = useCallback((msg: MessageItem) => {
    setMessages((prev) => {
      if (prev.some((m) => m.id === msg.id)) return prev;
      return [...prev, msg];
    });
    setConversations((prev) =>
      prev.map((c) =>
        c.id === selectedIdRef.current
          ? { ...c, lastMessage: { content: msg.content, createdAt: msg.createdAt, senderId: msg.senderId }, updatedAt: msg.createdAt }
          : c
      )
    );
  }, []);

  return (
    <div className="flex h-full overflow-hidden">
      <ConversationList
        conversations={conversations}
        selectedId={selectedId}
        onSelect={selectConversation}
        currentUserId={currentUserId}
        orgUsers={orgUsers}
        onStartDirect={openDirect}
      />
      <MessageArea
        conversationId={selectedId}
        messages={messages}
        loading={loadingMsgs}
        currentUserId={currentUserId}
        onMessageSent={onMessageSent}
      />
    </div>
  );
}
