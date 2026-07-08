"use client";

import { useEffect, useRef } from "react";

export type ChatSSEPayload = {
  type: "new_message";
  conversationId: string;
  message: {
    id: string;
    senderId: string;
    senderFirstName: string;
    senderLastName: string;
    senderAvatarUrl: string | null;
    content: string;
    createdAt: string;
  };
  lastMessage: {
    content: string;
    createdAt: string;
    senderId: string;
  };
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
