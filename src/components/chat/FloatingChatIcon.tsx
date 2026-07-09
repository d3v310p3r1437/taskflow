"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import { useChatContext } from "@/components/chat/ChatProvider";

export function FloatingChatIcon() {
  const pathname = usePathname();
  const router = useRouter();
  const { totalUnread } = useChatContext();

  const [pos, setPos] = useState({ right: 24, bottom: 24 });

  // Re-clamp position when the window is resized
  useEffect(() => {
    function onResize() {
      setPos((prev) => ({
        right:  Math.max(8, Math.min(window.innerWidth  - 56, prev.right)),
        bottom: Math.max(8, Math.min(window.innerHeight - 56, prev.bottom)),
      }));
    }
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  // Whether the last mousedown turned into a drag (suppress click navigation)
  const isDragging = useRef(false);
  const dragStart = useRef({ mouseX: 0, mouseY: 0, right: 24, bottom: 24 });

  // Hide on the chat page — the full page IS the chat
  if (pathname?.startsWith("/chat")) return null;

  function onMouseDown(e: React.MouseEvent) {
    e.preventDefault();
    isDragging.current = false;
    dragStart.current = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      right: pos.right,
      bottom: pos.bottom,
    };

    function onMouseMove(ev: MouseEvent) {
      const dx = ev.clientX - dragStart.current.mouseX;
      const dy = ev.clientY - dragStart.current.mouseY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) isDragging.current = true;
      setPos({
        right:  Math.max(8, Math.min(window.innerWidth  - 56, dragStart.current.right  - dx)),
        bottom: Math.max(8, Math.min(window.innerHeight - 56, dragStart.current.bottom - dy)),
      });
    }

    function onMouseUp() {
      document.removeEventListener("mousemove", onMouseMove);
      document.removeEventListener("mouseup", onMouseUp);
      // If mouseup happened outside the button, click won't fire —
      // reset the drag flag via rAF so it doesn't suppress the next real click.
      requestAnimationFrame(() => { isDragging.current = false; });
    }

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup", onMouseUp);
  }

  function handleClick() {
    if (!isDragging.current) router.push("/chat");
    isDragging.current = false;
  }

  const displayCount =
    totalUnread > 99 ? "99+" : totalUnread > 0 ? String(totalUnread) : null;

  return (
    <button
      aria-label="Чат нээх"
      title="Чат"
      style={{ position: "fixed", right: pos.right, bottom: pos.bottom, zIndex: 50 }}
      className="relative flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-shadow hover:shadow-xl active:scale-95 select-none cursor-grab active:cursor-grabbing"
      onMouseDown={onMouseDown}
      onClick={handleClick}
    >
      <MessageSquare className="h-5 w-5" />
      {displayCount && (
        <span className="absolute -top-1 -right-1 flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-destructive text-[10px] font-bold text-destructive-foreground px-1">
          {displayCount}
        </span>
      )}
    </button>
  );
}
