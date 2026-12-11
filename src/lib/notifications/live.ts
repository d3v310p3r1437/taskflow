"use client";

// Live notification signals on the client. ChatProvider receives `{ type: "notification", kind }`
// on the app-wide user stream and re-broadcasts it as a DOM event; any component can listen
// without opening its own connection (browsers allow ~6 per origin).

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

const EVENT = "taskflow:notification";

export function dispatchNotificationSignal(kind: string) {
  window.dispatchEvent(new CustomEvent<string>(EVENT, { detail: kind }));
}

export { LIVE_PREFIX, isNotificationKind, PLAN_LIVE_KINDS } from "./live-kinds";

/** Notification types that change what the /quiz board ("Миний тест") lists. */
export const QUIZ_BOARD_KINDS: ReadonlySet<string> = new Set(["quiz", "quiz_live", "crossword", "wordsearch"]);

/** Min. time hidden before returning to the tab re-reads the page (avoids refresh on quick alt-tab). */
export const REFOCUS_MIN_HIDDEN_MS = 10_000;

export function shouldRefreshOnReturn(hiddenAt: number | null, now: number, minHiddenMs = REFOCUS_MIN_HIDDEN_MS): boolean {
  return hiddenAt !== null && now - hiddenAt >= minHiddenMs;
}

/**
 * Run `run` after a matching notification signal — but never in a hidden tab: there it is only
 * remembered and runs once the tab is shown again. A random delay (up to `jitterMs`) spreads the
 * work when one publish reaches a whole organisation at once. With `refocusAfterMs`, returning to
 * the tab after being hidden that long also runs it (covers changes that send no notification).
 */
export function useVisibleSignal(
  matches: (kind: string) => boolean,
  run: () => void,
  opts: { delayMs: number; jitterMs: number; refocusAfterMs?: number },
) {
  const latest = useRef({ matches, run });
  useEffect(() => { latest.current = { matches, run }; });
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const dirty = useRef(false);
  const { delayMs, jitterMs, refocusAfterMs } = opts;

  useEffect(() => {
    const schedule = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => latest.current.run(), delayMs + Math.random() * jitterMs);
    };
    const onSignal = (e: Event) => {
      if (!latest.current.matches((e as CustomEvent<string>).detail)) return;
      if (document.visibilityState === "hidden") { dirty.current = true; return; }
      schedule();
    };
    let hiddenAt: number | null = document.visibilityState === "hidden" ? Date.now() : null;
    const onVis = () => {
      if (document.visibilityState === "hidden") { hiddenAt = Date.now(); return; }
      const longAway = refocusAfterMs !== undefined && shouldRefreshOnReturn(hiddenAt, Date.now(), refocusAfterMs);
      if (dirty.current || longAway) { dirty.current = false; schedule(); }
      hiddenAt = null;
    };
    window.addEventListener(EVENT, onSignal);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener(EVENT, onSignal);
      document.removeEventListener("visibilitychange", onVis);
      if (timer.current) clearTimeout(timer.current);
    };
  }, [delayMs, jitterMs, refocusAfterMs]);
}

/**
 * Keep a server-rendered page current: re-read it after a notification of one of `kinds`, and
 * when the user comes back to the tab after a while (closing, reopening, a live session starting,
 * an "all"-audience item for someone who joined later send no notification).
 */
export function useLiveRefresh(kinds: ReadonlySet<string>) {
  const router = useRouter();
  useVisibleSignal((k) => kinds.has(k), () => router.refresh(), {
    delayMs: 300, jitterMs: 1500, refocusAfterMs: REFOCUS_MIN_HIDDEN_MS,
  });
}
