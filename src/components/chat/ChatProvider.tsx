"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";
import { useChatSSE, type ChatSSEPayload } from "@/hooks/use-chat-sse";
import { getMyConversations } from "@/server/actions/chat";
import type { ConversationListItem } from "@/server/actions/chat";

interface ChatContextValue {
  conversations: ConversationListItem[];
  totalUnread: number;
  setConversations: React.Dispatch<React.SetStateAction<ConversationListItem[]>>;
  subscribeSSE: (handler: (payload: ChatSSEPayload) => void) => () => void;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({
  children,
  currentUserId,
}: {
  children: React.ReactNode;
  currentUserId: string;
}) {
  const [conversations, setConversations] = useState<ConversationListItem[]>([]);

  // Ref for stale-closure-free reads inside the SSE callback
  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  // Registered per-component SSE subscribers (e.g. ChatClient)
  const sseHandlers = useRef<Set<(payload: ChatSSEPayload) => void>>(new Set());

  // Initial load for the unread badge.
  // Guard: if ChatClient already seeded from SSR data (length > 0), don't overwrite
  // with the async result — it may arrive after SSE updates are already applied.
  useEffect(() => {
    let cancelled = false;
    getMyConversations().then((r) => {
      if (!cancelled && r.ok) {
        setConversations((prev) => (prev.length === 0 ? r.data : prev));
      }
    });
    return () => { cancelled = true; };
  }, []);

  const handleSSE = useCallback(
    (payload: ChatSSEPayload) => {
      // --- Conversation-list / unread updates ---
      switch (payload.type) {
        case "new_message": {
          const known = conversationsRef.current.some(
            (c) => c.id === payload.conversationId
          );
          if (known) {
            setConversations((prev) => {
              const idx = prev.findIndex((c) => c.id === payload.conversationId);
              if (idx === -1) return prev;
              const updated = [...prev];
              const conv = {
                ...updated[idx],
                lastMessage: payload.lastMessage,
                updatedAt: new Date().toISOString(),
                // Don't increment for own messages; ChatClient zeros it when viewing
                unreadCount:
                  payload.message.senderId === currentUserId
                    ? updated[idx].unreadCount
                    : updated[idx].unreadCount + 1,
              };
              updated.splice(idx, 1);
              return [conv, ...updated];
            });
          } else {
            // Unknown conversation — refresh the full list
            getMyConversations().then((r) => {
              if (r.ok) setConversations(r.data);
            });
          }
          break;
        }
        case "conversation_created":
        case "member_added":
          getMyConversations().then((r) => {
            if (r.ok) setConversations(r.data);
          });
          break;
        case "member_removed":
          if (payload.userId === currentUserId) {
            setConversations((prev) =>
              prev.filter((c) => c.id !== payload.conversationId)
            );
          }
          break;
        case "conversation_deleted":
          setConversations((prev) =>
            prev.filter((c) => c.id !== payload.conversationId)
          );
          break;
        case "group_updated":
          setConversations((prev) =>
            prev.map((c) =>
              c.id === payload.conversationId ? { ...c, name: payload.name } : c
            )
          );
          break;
      }

      // Fan-out to per-component subscribers
      for (const handler of sseHandlers.current) {
        handler(payload);
      }
    },
    [currentUserId]
  );

  // Single global SSE connection owned by this provider
  useChatSSE(handleSSE);

  const subscribeSSE = useCallback(
    (handler: (payload: ChatSSEPayload) => void) => {
      sseHandlers.current.add(handler);
      return () => {
        sseHandlers.current.delete(handler);
      };
    },
    []
  );

  const totalUnread = conversations.reduce((sum, c) => sum + c.unreadCount, 0);

  return (
    <ChatContext.Provider
      value={{ conversations, totalUnread, setConversations, subscribeSSE }}
    >
      {children}
    </ChatContext.Provider>
  );
}

export function useChatContext() {
  const ctx = useContext(ChatContext);
  if (!ctx) throw new Error("useChatContext must be used within ChatProvider");
  return ctx;
}

// Null-safe variant — returns 0 when rendered outside ChatProvider (e.g. no-session shell)
export function useTotalUnread(): number {
  return useContext(ChatContext)?.totalUnread ?? 0;
}
