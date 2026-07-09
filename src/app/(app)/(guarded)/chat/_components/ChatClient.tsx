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

  const selectedIdRef    = useRef(selectedId);
  selectedIdRef.current  = selectedId;
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  // ── SSE event handler ──────────────────────────────────────────────
  const handleSSEEvent = useCallback((payload: ChatSSEPayload) => {
    switch (payload.type) {
      case "new_message": {
        const currentSelected = selectedIdRef.current;
        const known = conversationsRef.current.some((c) => c.id === payload.conversationId);

        if (!known) {
          startTransition(async () => {
            const result = await getMyConversations();
            if (result.ok) setConversations(result.data);
          });
          return;
        }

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

        if (payload.conversationId === currentSelected) {
          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.message.id)) return prev;
            return [...prev, payload.message];
          });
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

      case "conversation_created": {
        // New conversation (group created or added to group) — refresh list
        startTransition(async () => {
          const result = await getMyConversations();
          if (result.ok) setConversations(result.data);
        });
        break;
      }

      case "group_updated": {
        setConversations((prev) =>
          prev.map((c) =>
            c.id === payload.conversationId ? { ...c, name: payload.name } : c
          )
        );
        break;
      }

      case "member_removed": {
        if (payload.userId === currentUserId) {
          // Current user was removed / left — remove from list and deselect
          setConversations((prev) => prev.filter((c) => c.id !== payload.conversationId));
          if (selectedIdRef.current === payload.conversationId) {
            setSelectedId(null);
            setMessages([]);
          }
        }
        break;
      }

      case "conversation_deleted": {
        setConversations((prev) => prev.filter((c) => c.id !== payload.conversationId));
        if (selectedIdRef.current === payload.conversationId) {
          setSelectedId(null);
          setMessages([]);
          toast.info("Групп устгагдлаа.");
        }
        break;
      }

      case "member_added":
        // No client action needed — group info modal reloads on open
        break;
    }
  }, [currentUserId]); // eslint-disable-line react-hooks/exhaustive-deps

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

  // ── Group created ─────────────────────────────────────────────────
  const onGroupCreated = useCallback(async (conversationId: string) => {
    const result = await getMyConversations();
    if (result.ok) setConversations(result.data);
    await selectConversation(conversationId);
  }, [selectConversation]);

  // ── Optimistic message send ───────────────────────────────────────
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
  }, []);

  // ── Conversation removed (leave/delete) ──────────────────────────
  const onConversationRemoved = useCallback(() => {
    if (selectedIdRef.current) {
      setConversations((prev) => prev.filter((c) => c.id !== selectedIdRef.current));
      setSelectedId(null);
      setMessages([]);
    }
  }, []);

  // ── Group name updated ────────────────────────────────────────────
  const onGroupNameUpdated = useCallback((convId: string, name: string) => {
    setConversations((prev) =>
      prev.map((c) => c.id === convId ? { ...c, name } : c)
    );
  }, []);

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
      />
      <MessageArea
        conversationId={selectedId}
        conversation={selectedConversation}
        messages={messages}
        loading={loadingMsgs}
        currentUserId={currentUserId}
        orgUsers={orgUsers}
        onMessageSent={onMessageSent}
        onConversationLeft={onConversationRemoved}
        onConversationDeleted={onConversationRemoved}
        onGroupNameUpdated={onGroupNameUpdated}
      />
    </div>
  );
}
