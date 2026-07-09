"use client";

import { usePathname } from "next/navigation";
import { FloatingChatIcon } from "@/components/chat/FloatingChatIcon";
import { ChatListPanel } from "@/components/chat/ChatListPanel";
import { MiniChatWindow } from "@/components/chat/MiniChatWindow";
import { useChatContext } from "@/components/chat/ChatProvider";

export function GlobalChatUI() {
  const pathname    = usePathname();
  const { openWindows } = useChatContext();

  // On the full /chat page, mini windows and the panel are not needed
  const isOnChat = pathname?.startsWith("/chat");

  return (
    <>
      <FloatingChatIcon />
      {!isOnChat && <ChatListPanel />}
      {!isOnChat &&
        openWindows.map((convId, index) => (
          <MiniChatWindow
            key={convId}
            conversationId={convId}
            index={index}
            total={openWindows.length}
          />
        ))}
    </>
  );
}
