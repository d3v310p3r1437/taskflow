"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { MessageSquarePlus, Search, MessageSquare, Users } from "lucide-react";
import { NewChatModal } from "./NewChatModal";
import { GroupChatModal } from "./GroupChatModal";
import type { ConversationListItem, OrgUserForChat } from "@/server/actions/chat";
import { useChatContext } from "@/components/chat/ChatProvider";

interface Props {
  conversations: ConversationListItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  currentUserId: string;
  orgUsers: OrgUserForChat[];
  onStartDirect: (otherUserId: string) => void;
  onGroupCreated: (conversationId: string) => void;
  /** md:-с доош чат сонгогдсон үед list pane-г нуух (message pane харагдана). */
  hiddenOnMobile?: boolean;
}

function convDisplayName(c: ConversationListItem) {
  if (c.type === "direct" && c.otherUser) {
    return `${c.otherUser.lastName} ${c.otherUser.firstName}`;
  }
  return c.name ?? "Групп чат";
}

function lastMsgPreview(c: ConversationListItem, currentUserId: string): string {
  if (!c.lastMessage) return "";
  const prefix = c.lastMessage.senderId === currentUserId ? "Та: " : "";
  if (c.lastMessage.type === "system") return c.lastMessage.content;
  // Attachment messages may carry a caption — show it after the icon; the row
  // <p> is `truncate`, so long captions get an ellipsis automatically.
  if (c.lastMessage.type === "image") {
    return c.lastMessage.content ? `${prefix}🖼️ ${c.lastMessage.content}` : `${prefix}🖼️ Зураг`;
  }
  if (c.lastMessage.type === "file") {
    return c.lastMessage.content ? `${prefix}📎 ${c.lastMessage.content}` : `${prefix}📎 Файл`;
  }
  return `${prefix}${c.lastMessage.content}`;
}

function shortTime(iso: string) {
  const dt  = new Date(iso);
  const now = new Date();
  const sameDay = dt.toDateString() === now.toDateString();
  const h  = String(dt.getHours()).padStart(2, "0");
  const m  = String(dt.getMinutes()).padStart(2, "0");
  if (sameDay) return `${h}:${m}`;
  const mo = String(dt.getMonth() + 1).padStart(2, "0");
  const d  = String(dt.getDate()).padStart(2, "0");
  return `${mo}/${d}`;
}

export function ConversationList({
  conversations, selectedId, onSelect, currentUserId, orgUsers, onStartDirect, onGroupCreated,
  hiddenOnMobile = false,
}: Props) {
  const { onlineUsers } = useChatContext();
  const [search,       setSearch]       = useState("");
  const [directOpen,   setDirectOpen]   = useState(false);
  const [groupOpen,    setGroupOpen]    = useState(false);

  const filtered = conversations.filter((c) => {
    const name = convDisplayName(c).toLowerCase();
    return name.includes(search.toLowerCase());
  });

  return (
    <div
      className={cn(
        "w-full shrink-0 flex-col border-r border-border bg-card md:flex md:w-72",
        hiddenOnMobile ? "hidden" : "flex"
      )}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
        <h2 className="text-sm font-semibold text-foreground">Чат</h2>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setGroupOpen(true)}
            title="Групп чат үүсгэх"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <Users className="h-4 w-4" />
          </button>
          <button
            onClick={() => setDirectOpen(true)}
            title="Шинэ чат эхлүүлэх"
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
          >
            <MessageSquarePlus className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Search */}
      <div className="px-3 py-2 border-b border-border">
        <div className="relative">
          <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Хайх..."
            className="w-full rounded-md border border-input bg-background pl-8 pr-3 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30"
          />
        </div>
      </div>

      {/* List */}
      <div className="flex-1 overflow-y-auto">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full gap-2 px-4 py-8 text-center">
            <MessageSquare className="h-7 w-7 text-muted-foreground/30" />
            <p className="text-xs text-muted-foreground">
              {conversations.length === 0
                ? "Чат байхгүй. Шинэ чат эхлүүлнэ үү."
                : "Хайлтын үр дүн байхгүй."}
            </p>
          </div>
        ) : (
          filtered.map((conv) => {
            const name     = convDisplayName(conv);
            const isActive = selectedId === conv.id;
            const preview  = lastMsgPreview(conv, currentUserId);
            const isOnline = conv.type === "direct" && conv.otherUser
              ? onlineUsers.has(conv.otherUser.id)
              : false;

            return (
              <button
                key={conv.id}
                onClick={() => onSelect(conv.id)}
                className={cn(
                  "w-full flex items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/50",
                  isActive && "bg-primary/8 border-l-2 border-primary"
                )}
              >
                {/* Avatar / Icon with online dot */}
                <div className="relative shrink-0 mt-0.5">
                  <div
                    className={cn(
                      "h-9 w-9 rounded-full overflow-hidden",
                      conv.type === "group"
                        ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 flex items-center justify-center"
                        : conv.otherUser?.avatarUrl
                          ? ""
                          : "bg-primary/15 text-primary flex items-center justify-center"
                    )}
                    style={
                      conv.type === "direct" && conv.otherUser?.tierColor
                        ? { outline: `2px solid ${conv.otherUser.tierColor}`, outlineOffset: "1px" }
                        : undefined
                    }
                  >
                    {conv.type === "group"
                      ? <Users className="h-4 w-4" />
                      : conv.otherUser?.avatarUrl
                        ? <img src={conv.otherUser.avatarUrl} alt="" className="h-full w-full object-cover" />
                        : <span className="text-sm font-semibold">{(conv.otherUser?.firstName ?? name).charAt(0).toUpperCase()}</span>
                    }
                  </div>
                  {isOnline && (
                    <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-green-500 border-2 border-card" />
                  )}
                </div>

                {/* Info */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className={cn(
                      "text-sm truncate",
                      conv.unreadCount > 0 ? "font-semibold text-foreground" : "font-medium text-foreground"
                    )}>
                      {name}
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {conv.lastMessage && (
                        <span className="text-[10px] text-muted-foreground">
                          {shortTime(conv.lastMessage.createdAt)}
                        </span>
                      )}
                      {conv.unreadCount > 0 && (
                        <span className="flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">
                          {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
                        </span>
                      )}
                    </div>
                  </div>
                  {preview && (
                    <p className="text-xs text-muted-foreground truncate mt-0.5 leading-snug">
                      {preview}
                    </p>
                  )}
                </div>
              </button>
            );
          })
        )}
      </div>

      <NewChatModal
        open={directOpen}
        onClose={() => setDirectOpen(false)}
        users={orgUsers}
        onlineUsers={onlineUsers}
        onSelect={(userId) => { setDirectOpen(false); onStartDirect(userId); }}
      />
      <GroupChatModal
        open={groupOpen}
        onClose={() => setGroupOpen(false)}
        users={orgUsers}
        onCreated={(convId) => { setGroupOpen(false); onGroupCreated(convId); }}
      />
    </div>
  );
}
