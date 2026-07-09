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

const MAX_WINDOWS = 3;

interface ChatContextValue {
  conversations: ConversationListItem[];
  totalUnread: number;
  currentUserId: string;
  setConversations: React.Dispatch<React.SetStateAction<ConversationListItem[]>>;
  subscribeSSE: (handler: (payload: ChatSSEPayload) => void) => () => void;
  // Mini window management
  openWindows: string[];
  minimizedWindows: Set<string>;
  panelOpen: boolean;
  openChatWindow: (conversationId: string) => void;
  closeChatWindow: (conversationId: string) => void;
  toggleMinimizeWindow: (conversationId: string) => void;
  setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({
  children,
  currentUserId,
}: {
  children: React.ReactNode;
  currentUserId: string;
}) {
  const [conversations,    setConversations]    = useState<ConversationListItem[]>([]);
  const [openWindows,      setOpenWindows]      = useState<string[]>([]);
  const [minimizedWindows, setMinimizedWindows] = useState<Set<string>>(new Set());
  const [panelOpen,        setPanelOpen]        = useState(false);

  const conversationsRef = useRef(conversations);
  conversationsRef.current = conversations;

  const sseHandlers = useRef<Set<(payload: ChatSSEPayload) => void>>(new Set());

  useEffect(() => {
    let cancelled = false;
    getMyConversations().then((r) => {
      if (!cancelled && r.ok) {
        setConversations((prev) => (prev.length === 0 ? r.data : prev));
      }
    });
    return () => { cancelled = true; };
  }, []);

  // Sync: remove orphaned minimized entries when a window is evicted by MAX_WINDOWS
  useEffect(() => {
    setMinimizedWindows((prev) => {
      const orphans = [...prev].filter((id) => !openWindows.includes(id));
      if (orphans.length === 0) return prev;
      const next = new Set(prev);
      orphans.forEach((id) => next.delete(id));
      return next;
    });
  }, [openWindows]);

  const openChatWindow = useCallback((convId: string) => {
    setOpenWindows((prev) => {
      if (prev.includes(convId)) {
        // Already open — bring to front (rightmost = end of array)
        return [...prev.filter((id) => id !== convId), convId];
      }
      const next = [...prev, convId];
      return next.length > MAX_WINDOWS ? next.slice(next.length - MAX_WINDOWS) : next;
    });
    // Unminimize if it was minimized
    setMinimizedWindows((prev) => {
      if (!prev.has(convId)) return prev;
      const next = new Set(prev);
      next.delete(convId);
      return next;
    });
  }, []);

  const closeChatWindow = useCallback((convId: string) => {
    setOpenWindows((prev) => prev.filter((id) => id !== convId));
    setMinimizedWindows((prev) => {
      if (!prev.has(convId)) return prev;
      const next = new Set(prev);
      next.delete(convId);
      return next;
    });
  }, []);

  const toggleMinimizeWindow = useCallback((convId: string) => {
    setMinimizedWindows((prev) => {
      const next = new Set(prev);
      if (next.has(convId)) next.delete(convId);
      else next.add(convId);
      return next;
    });
  }, []);

  const handleSSE = useCallback(
    (payload: ChatSSEPayload) => {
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
                unreadCount:
                  payload.message.senderId === currentUserId
                    ? updated[idx].unreadCount
                    : updated[idx].unreadCount + 1,
              };
              updated.splice(idx, 1);
              return [conv, ...updated];
            });
          } else {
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
            closeChatWindow(payload.conversationId);
          }
          break;
        case "conversation_deleted":
          setConversations((prev) =>
            prev.filter((c) => c.id !== payload.conversationId)
          );
          closeChatWindow(payload.conversationId);
          break;
        case "group_updated":
          setConversations((prev) =>
            prev.map((c) =>
              c.id === payload.conversationId ? { ...c, name: payload.name } : c
            )
          );
          break;
      }

      for (const handler of sseHandlers.current) {
        handler(payload);
      }
    },
    [currentUserId, closeChatWindow]
  );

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
      value={{
        conversations,
        totalUnread,
        currentUserId,
        setConversations,
        subscribeSSE,
        openWindows,
        minimizedWindows,
        panelOpen,
        openChatWindow,
        closeChatWindow,
        toggleMinimizeWindow,
        setPanelOpen,
      }}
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
