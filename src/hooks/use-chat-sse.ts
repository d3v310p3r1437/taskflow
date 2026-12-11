"use client";

import { useEffect, useRef } from "react";
import type { MessageItem, ReactionSummary } from "@/server/actions/chat";

export type ChatSSEPayload =
  | {
      type: "new_message";
      conversationId: string;
      message: MessageItem;
      lastMessage: { content: string; type: string; createdAt: string; senderId: string };
    }
  | {
      type: "reaction_update";
      conversationId: string;
      messageId: string;
      reactions: ReactionSummary[];
    }
  | {
      type: "message_edited";
      conversationId: string;
      messageId: string;
      content: string;
      editedAt: string;
    }
  | {
      type: "message_deleted";
      conversationId: string;
      messageId: string;
    }
  | {
      type: "typing";
      conversationId: string;
      userId: string;
      firstName: string;
      lastName: string;
    }
  | {
      type: "conversation_created";
      conversationId: string;
    }
  | {
      type: "member_added";
      conversationId: string;
      userId: string;
      firstName: string;
      lastName: string;
    }
  | {
      type: "member_removed";
      conversationId: string;
      userId: string;
    }
  | {
      type: "member_role_changed";
      conversationId: string;
      userId: string;
      role: "admin" | "member";
    }
  | {
      type: "group_updated";
      conversationId: string;
      name: string;
    }
  | {
      type: "conversation_deleted";
      conversationId: string;
    }
  | {
      // Initial snapshot of all online user IDs in the org, sent on SSE connect
      type: "presence_update";
      onlineUserIds: string[];
    }
  | {
      // Fired when a user connects or disconnects
      type: "presence_changed";
      userId: string;
      status: "online" | "offline";
    }
  | {
      // Fired when a conversation member reads messages
      type: "read_receipt";
      conversationId: string;
      userId: string;
      lastReadAt: string;
    }
  | {
      // Self-directed: sent to the reader's OWN connections so every tab/surface
      // (mini window, full chat page) converges its unread badge to 0.
      type: "conversation_read";
      conversationId: string;
    }
  | {
      // A notification was written for this user (src/lib/notify.ts) — no content, re-read.
      type: "notification";
      kind: string;
    };

export function useChatSSE(onEvent: (payload: ChatSSEPayload) => void) {
  const onEventRef = useRef(onEvent);
  onEventRef.current = onEvent;

  useEffect(() => {
    let es: EventSource | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retries  = 0;
    let mounted  = true;

    function connect() {
      if (!mounted) return;
      es = new EventSource("/api/chat/stream");

      es.onopen = () => { retries = 0; };

      es.onmessage = (e) => {
        try {
          const payload = JSON.parse(e.data) as ChatSSEPayload;
          onEventRef.current(payload);
        } catch { /* ignore malformed */ }
      };

      es.onerror = () => {
        es?.close();
        es = null;
        if (!mounted) return;
        const delay = Math.min(500 * 2 ** retries, 30_000);
        retries = Math.min(retries + 1, 10);
        retryTimer = setTimeout(connect, delay);
      };
    }

    connect();

    return () => {
      mounted = false;
      es?.close();
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, []);
}
