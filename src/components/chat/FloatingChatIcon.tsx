"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { MessageSquare } from "lucide-react";
import { useChatContext } from "@/components/chat/ChatProvider";

export function FloatingChatIcon() {
  const pathname = usePathname();
  const router   = useRouter();
  const { totalUnread, panelOpen, setPanelOpen, iconEffectiveBottom } = useChatContext();

  const [pos, setPos] = useState({ right: 24, bottom: 90 });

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

  const isDragging = useRef(false);
  const dragStart  = useRef({ mouseX: 0, mouseY: 0, right: 24, bottom: 90 });

  if (pathname?.startsWith("/chat")) return null;

  function onMouseDown(e: React.MouseEvent) {
    e.preventDefault();
    isDragging.current = false;
    dragStart.current  = {
      mouseX: e.clientX,
      mouseY: e.clientY,
      right:  pos.right,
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
      document.removeEventListener("mouseup",   onMouseUp);
      requestAnimationFrame(() => { isDragging.current = false; });
    }

    document.addEventListener("mousemove", onMouseMove);
    document.addEventListener("mouseup",   onMouseUp);
  }

  function handleClick() {
    if (isDragging.current) { isDragging.current = false; return; }
    isDragging.current = false;
    if (window.innerWidth < 768) {
      router.push("/chat");
    } else {
      setPanelOpen((prev) => !prev);
    }
  }

  const displayCount =
    totalUnread > 99 ? "99+" : totalUnread > 0 ? String(totalUnread) : null;

  // When full (non-minimized) windows are open, lift the icon above them
  const effectiveBottom = Math.max(pos.bottom, iconEffectiveBottom);

  return (
    <button
      aria-label="Чат нээх"
      title={panelOpen ? "Чат хаах" : "Чат нээх"}
      style={{
        position: "fixed",
        right:    pos.right,
        bottom:   effectiveBottom,
        zIndex:   45,
        transition: "bottom 0.25s ease",
      }}
      // phones: chat is in the bottom bar
      className="relative hidden h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:shadow-xl active:scale-95 select-none cursor-grab active:cursor-grabbing md:flex"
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
