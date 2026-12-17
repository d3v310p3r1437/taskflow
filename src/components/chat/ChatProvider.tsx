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
import { dispatchNotificationSignal } from "@/lib/notifications/live";
import { getMyConversations } from "@/server/actions/chat";
import type { ConversationListItem } from "@/server/actions/chat";

const MAX_WINDOWS = 3;

// Full mini-window height: header 48 + messages 300 + input+bars ~70
const WINDOW_FULL_HEIGHT  = 420;
const ICON_DEFAULT_BOTTOM = 90;


// Single shared AudioContext — avoids the browser's per-page context limit (~6)
let _sharedAudioCtx: AudioContext | null = null;
function getAudioCtx(): AudioContext | null {
  try {
    if (!_sharedAudioCtx || _sharedAudioCtx.state === "closed") {
      _sharedAudioCtx = new AudioContext();
    }
    return _sharedAudioCtx;
  } catch { return null; }
}

function playNotificationSound() {
  try {
    const ctx = getAudioCtx();
    if (!ctx) return;
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = "sine";
    osc.frequency.setValueAtTime(880, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(1100, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.25, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + 0.3);
  } catch { /* AudioContext not available */ }
}

interface ChatContextValue {
  conversations: ConversationListItem[];
  totalUnread: number;
  currentUserId: string;
  onlineUsers: Set<string>;
  soundEnabled: boolean;
  setSoundEnabled: (v: boolean) => void;
  setConversations: React.Dispatch<React.SetStateAction<ConversationListItem[]>>;
  subscribeSSE: (handler: (payload: ChatSSEPayload) => void) => () => void;
  // Mini window management
  openWindows: string[];
  minimizedWindows: Set<string>;
  panelOpen: boolean;
  // Computed effective icon bottom (auto-lifts above open full windows)
  iconEffectiveBottom: number;
  openChatWindow: (conversationId: string) => void;
  closeChatWindow: (conversationId: string) => void;
  toggleMinimizeWindow: (conversationId: string) => void;
  setPanelOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

const ChatContext = createContext<ChatContextValue | null>(null);

export function ChatProvider({
  children,
  currentUserId,
  enabled = true,
}: {
  children: React.ReactNode;
  currentUserId: string;
  /**
   * RM-23: false when the org's chat module is off — chat actions are never called (they would
   * throw FORBIDDEN). The user stream stays open: it also carries core notification signals
   * (src/lib/notify.ts); the route then sends no presence and no chat events.
   */
  enabled?: boolean;
}) {
  const [conversations,    setConversations]    = useState<ConversationListItem[]>([]);
  const [openWindows,      setOpenWindows]      = useState<string[]>([]);
  const [minimizedWindows, setMinimizedWindows] = useState<Set<string>>(new Set());
  const [panelOpen,        setPanelOpen]        = useState(false);
  const [onlineUsers,      setOnlineUsers]      = useState<Set<string>>(new Set());
  const [soundEnabled,     setSoundEnabledState] = useState(() => {
    if (typeof window === "undefined") return true;
    return localStorage.getItem("chat_sound") !== "false";
  });

  const conversationsRef    = useRef(conversations);
  const openWindowsRef      = useRef(openWindows);
  const minimizedWindowsRef = useRef(minimizedWindows);
  conversationsRef.current    = conversations;
  openWindowsRef.current      = openWindows;
  minimizedWindowsRef.current = minimizedWindows;

  const sseHandlers = useRef<Set<(payload: ChatSSEPayload) => void>>(new Set());

  function setSoundEnabled(v: boolean) {
    setSoundEnabledState(v);
    localStorage.setItem("chat_sound", v ? "true" : "false");
  }

  const refreshConversations = useCallback(() => {
    if (!enabled) return;
    getMyConversations().then((r) => {
      if (r.ok) setConversations(r.data);
    });
  }, [enabled]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getMyConversations().then((r) => {
      if (!cancelled && r.ok) {
        setConversations((prev) => (prev.length === 0 ? r.data : prev));
      }
    });
    return () => { cancelled = true; };
  }, [enabled]);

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
        return [...prev.filter((id) => id !== convId), convId];
      }
      const next = [...prev, convId];
      return next.length > MAX_WINDOWS ? next.slice(next.length - MAX_WINDOWS) : next;
    });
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
          // System events (member add/remove/leave/role) never bump unread or play sound
          const isSystem = payload.message.type === "system";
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
                  payload.message.senderId === currentUserId || isSystem
                    ? updated[idx].unreadCount
                    : updated[idx].unreadCount + 1,
              };
              updated.splice(idx, 1);
              return [conv, ...updated];
            });
          } else {
            refreshConversations();
          }
          // Play sound if: sender is not me, not a system event, window hidden/minimized/not open
          if (!isSystem && payload.message.senderId !== currentUserId) {
            const wins = openWindowsRef.current;
            const mins = minimizedWindowsRef.current;
            const convId = payload.conversationId;
            const isVisible = wins.includes(convId) && !mins.has(convId) && !document.hidden;
            if (!isVisible && soundEnabled) {
              playNotificationSound();
            }
          }
          break;
        }
        case "conversation_created":
        case "member_added":
          refreshConversations();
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
        case "conversation_read":
          // Self-directed read sync — another tab/surface marked this read.
          setConversations((prev) =>
            prev.map((c) =>
              c.id === payload.conversationId ? { ...c, unreadCount: 0 } : c
            )
          );
          break;
        case "presence_update":
          setOnlineUsers(new Set(payload.onlineUserIds));
          break;
        case "presence_changed":
          setOnlineUsers((prev) => {
            const next = new Set(prev);
            if (payload.status === "online") next.add(payload.userId);
            else next.delete(payload.userId);
            return next;
          });
          break;
      }

      // Not chat: hand notification signals to the page (bell, /quiz board) as a DOM event.
      if (payload.type === "notification") {
        dispatchNotificationSignal(payload.kind);
        return;
      }

      for (const handler of sseHandlers.current) {
        handler(payload);
      }
    },
    [currentUserId, closeChatWindow, soundEnabled, refreshConversations]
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

  // Effective icon bottom: lift icon above open full windows.
  // Minimized avatars stack upward from there, so no extra space needed here.
  const hasFullWindows      = openWindows.some((id) => !minimizedWindows.has(id));
  const iconEffectiveBottom = hasFullWindows
    ? Math.max(ICON_DEFAULT_BOTTOM, WINDOW_FULL_HEIGHT + 16)
    : ICON_DEFAULT_BOTTOM;

  return (
    <ChatContext.Provider
      value={{
        conversations,
        totalUnread,
        currentUserId,
        onlineUsers,
        soundEnabled,
        setSoundEnabled,
        setConversations,
        subscribeSSE,
        openWindows,
        minimizedWindows,
        panelOpen,
        iconEffectiveBottom,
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
