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

export type TypingUser = { userId: string; name: string };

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
  const [typingUsers,   setTypingUsers]   = useState<TypingUser[]>([]);
  const [,              startTransition]  = useTransition();

  const selectedIdRef    = useRef(selectedId);
  selectedIdRef.current  = selectedId;
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  // Per-user typing timers: userId → clearTimeout handle
  const typingTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());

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
          // Clear typing for the sender when their message arrives
          const senderId = payload.message.senderId;
          const timer = typingTimers.current.get(senderId);
          if (timer) {
            clearTimeout(timer);
            typingTimers.current.delete(senderId);
          }
          setTypingUsers((prev) => prev.filter((u) => u.userId !== senderId));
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
                ? { ...m, deletedAt: new Date().toISOString(), content: "", editedAt: null, attachments: [], reactions: [] }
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

        // Auto-clear after 4 seconds
        const existing = typingTimers.current.get(uid);
        if (existing) clearTimeout(existing);
        typingTimers.current.set(uid, setTimeout(() => {
          setTypingUsers((prev) => prev.filter((u) => u.userId !== uid));
          typingTimers.current.delete(uid);
        }, 4000));
        break;
      }

      case "conversation_created": {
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
        break;
    }
  }, [currentUserId]); // eslint-disable-line react-hooks/exhaustive-deps

  useChatSSE(handleSSEEvent);

  // ── Select conversation ────────────────────────────────────────────
  const selectConversation = useCallback(async (convId: string) => {
    setSelectedId(convId);
    setLoadingMsgs(true);
    setMessages([]);
    setTypingUsers([]);

    // Clear all typing timers when switching conversation
    for (const timer of typingTimers.current.values()) clearTimeout(timer);
    typingTimers.current.clear();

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
        typingUsers={typingUsers}
        onMessageSent={onMessageSent}
        onConversationLeft={onConversationRemoved}
        onConversationDeleted={onConversationRemoved}
        onGroupNameUpdated={onGroupNameUpdated}
      />
    </div>
  );
}
