"use client";

import { usePathname } from "next/navigation";
import { Users } from "lucide-react";
import { FloatingChatIcon } from "@/components/chat/FloatingChatIcon";
import { ChatListPanel } from "@/components/chat/ChatListPanel";
import { MiniChatWindow } from "@/components/chat/MiniChatWindow";
import { useChatContext } from "@/components/chat/ChatProvider";

// Must match MiniChatWindow constants
const ICON_SIZE  = 48;
const ICON_GAP   = 8;
const ICON_RIGHT = 24;

export function GlobalChatUI() {
  const pathname = usePathname();
  const {
    openWindows,
    minimizedWindows,
    conversations,
    iconEffectiveBottom,
    openChatWindow,
  } = useChatContext();

  const isOnChat = pathname?.startsWith("/chat");

  // Split open windows into full and minimized
  const fullWindows      = openWindows.filter((id) => !minimizedWindows.has(id));
  const minimizedList    = openWindows.filter((id) =>  minimizedWindows.has(id));

  return (
    <>
      <FloatingChatIcon />

      {/* Minimized window avatars — stacked above the floating icon */}
      {!isOnChat && minimizedList.map((convId, idx) => {
        const conv         = conversations.find((c) => c.id === convId);
        const name         = conv
          ? conv.type === "direct" && conv.otherUser
            ? `${conv.otherUser.lastName} ${conv.otherUser.firstName}`
            : (conv.name ?? "Групп")
          : "Чат";
        const isGroup      = conv?.type === "group";
        const avatarUrl    = !isGroup ? (conv?.otherUser?.avatarUrl ?? null) : null;
        const avatarInitial = conv?.type === "direct" && conv.otherUser
          ? conv.otherUser.firstName.charAt(0).toUpperCase()
          : (conv?.name ?? "Г").charAt(0).toUpperCase();
        // Stack avatars above the floating icon: base = icon bottom + icon height + gap
        const avatarBase  = iconEffectiveBottom + ICON_SIZE + ICON_GAP;
        const screenH     = typeof window !== "undefined" ? window.innerHeight : 900;
        const bottom      = Math.min(screenH - ICON_SIZE - 8, avatarBase + idx * (ICON_SIZE + ICON_GAP));
        const unread  = conv?.unreadCount ?? 0;

        return (
          <button
            key={convId}
            title={`${name} — Нээх`}
            onClick={() => openChatWindow(convId)}
            style={{
              position: "fixed",
              right:    ICON_RIGHT,
              bottom:   bottom,
              width:    ICON_SIZE,
              height:   ICON_SIZE,
              zIndex:   45,
            }}
            className="relative flex items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg hover:shadow-xl hover:scale-105 active:scale-95 transition-all duration-150 select-none animate-chat-avatar-in"
          >
            {isGroup ? (
              <Users className="h-5 w-5" />
            ) : avatarUrl ? (
              <div className="absolute inset-0 rounded-full overflow-hidden">
                <img src={avatarUrl} alt="" className="h-full w-full object-cover" />
              </div>
            ) : (
              <span className="text-sm font-semibold">{avatarInitial}</span>
            )}
            {unread > 0 && (
              <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive text-[9px] font-bold text-destructive-foreground px-1 leading-none z-10">
                {unread > 99 ? "99+" : unread}
              </span>
            )}
          </button>
        );
      })}

      {!isOnChat && <ChatListPanel />}

      {!isOnChat && fullWindows.map((convId, index) => (
        <MiniChatWindow
          key={convId}
          conversationId={convId}
          index={index}
          total={fullWindows.length}
        />
      ))}
    </>
  );
}
