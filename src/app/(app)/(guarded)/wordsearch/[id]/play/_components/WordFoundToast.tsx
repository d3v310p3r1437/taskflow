"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

export interface WordFoundToastItem { id: string; name: string }

interface StackProps {
  toasts: WordFoundToastItem[];
  onExpire: (id: string) => void;
}

// Бусад тоглогч (ӨӨРӨӨ БИШ) үг олоход ~2 секунд орчим хөвж гараад алга болох мэдэгдэл —
// доор байгаа глобал sonner Toaster (bottom-right, error/success зориулалттай)-той
// давхцахгүйн тулд эсрэг буланд (top-right) байрлана. CSS transition 3 фазтай
// (enter→visible→exit) — шинэ tailwind.config/keyframes шаардлагагүй.
function Toast({ item, onExpire }: { item: WordFoundToastItem; onExpire: (id: string) => void }) {
  const [phase, setPhase] = useState<"enter" | "visible" | "exit">("enter");

  useEffect(() => {
    const toVisible = setTimeout(() => setPhase("visible"), 20);
    const toExit = setTimeout(() => setPhase("exit"), 1600);
    const toRemove = setTimeout(() => onExpire(item.id), 2000);
    return () => { clearTimeout(toVisible); clearTimeout(toExit); clearTimeout(toRemove); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  return (
    <div
      className={`rounded-full border border-border bg-card/95 px-3 py-1.5 text-xs font-medium text-foreground shadow-lg backdrop-blur-sm transition-all duration-500 ease-out ${
        phase === "enter"
          ? "opacity-0 translate-y-2 scale-95"
          : phase === "visible"
            ? "opacity-100 translate-y-0 scale-100"
            : "opacity-0 -translate-y-3 scale-95"
      }`}
    >
      <span className="text-primary">{item.name}</span>{" "}
      <span className="text-green-600 dark:text-green-400">+1</span>
    </div>
  );
}

// ЧУХАЛ (2026-09-04 засвар): `position: fixed` ч гэсэн DOM-ийн parent chain дэх
// `overflow-hidden`/`overflow-auto` ancestor (app-shell.tsx-ийн main wrapper) РЕНДЕРИЙН
// түвшинд ClIP хийдэг (viewport-той харьцангуй БАЙРЛАЛ тооцоологдох нь тусдаа асуудал,
// paint clipping өөр) — тул toast харагдахгүй болдог байсан. `document.body`-д шууд
// Portal-аар зурж, АЛЬ ч ancestor-ийн overflow-той хамааралгүй болгов.
export function WordFoundToastStack({ toasts, onExpire }: StackProps) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  if (!mounted || toasts.length === 0) return null;

  return createPortal(
    <div className="pointer-events-none fixed top-20 right-4 z-[100] flex flex-col items-end gap-2">
      {toasts.map((t) => <Toast key={t.id} item={t} onExpire={onExpire} />)}
    </div>,
    document.body,
  );
}
