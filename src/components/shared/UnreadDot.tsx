"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

const HOVER_MS = 600;

/**
 * U-12: the unread dot of a notification is its own control — resting the pointer on it for
 * 600 ms (or clicking / pressing Enter) marks the notification read without opening it.
 * The short delay guards against marking while the pointer only passes over the list.
 * Render it as a SIBLING of the row's main button (never nested inside a <button>).
 */
export function UnreadDot({ onRead, className }: { onRead: () => void; className?: string }) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const done = useRef(false);

  const fire = () => {
    if (done.current) return;
    done.current = true;
    onRead();
  };
  const cancel = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);

  return (
    <button
      type="button"
      aria-label="Уншсан болгох"
      title="Уншсан болгох"
      onPointerEnter={(e) => {
        if (e.pointerType !== "mouse") return; // touch: tap instead
        cancel();
        timer.current = setTimeout(fire, HOVER_MS);
      }}
      onPointerLeave={cancel}
      onClick={(e) => { e.stopPropagation(); cancel(); fire(); }}
      className={cn(
        "group/dot flex h-6 w-6 shrink-0 items-center justify-center rounded-full",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      <span className="h-2 w-2 rounded-full bg-accent transition-transform group-hover/dot:scale-150" />
    </button>
  );
}
