"use client";

// RM-10b: follow word search change signals (SSE) and refresh the server-rendered page.
// Signals are bare ("collection_updated", "status_changed", "play_started", …) — router.refresh()
// re-reads only what this user may see. Bursts (several words decided at once) collapse into one
// refresh. Use ONE stream per page: browsers allow ~6 HTTP/1.1 connections per origin.

import { useEffect } from "react";
import { useRouter } from "next/navigation";

export function useWordSearchSignals(url: string | null, types: readonly string[]) {
  const router = useRouter();
  const key = types.join(",");
  useEffect(() => {
    if (!url) return;
    const wanted = new Set(key.split(","));
    let timer: ReturnType<typeof setTimeout> | null = null;
    const es = new EventSource(url);
    es.onmessage = (e) => {
      try {
        const payload = JSON.parse(e.data) as { type?: string };
        if (!payload.type || !wanted.has(payload.type)) return;
        if (timer) clearTimeout(timer);
        timer = setTimeout(() => router.refresh(), 300);
      } catch { /* keepalive comment or unknown payload */ }
    };
    es.onerror = () => console.debug("wordsearch signal stream алдаа/тасарлаа");
    return () => {
      if (timer) clearTimeout(timer);
      es.close();
    };
  }, [url, key, router]);
}

/** One puzzle's own stream (admin pages). */
export function usePuzzleSignals(puzzleId: string, enabled: boolean, types: readonly string[]) {
  useWordSearchSignals(enabled ? `/api/wordsearch/${puzzleId}/stream` : null, types);
}
