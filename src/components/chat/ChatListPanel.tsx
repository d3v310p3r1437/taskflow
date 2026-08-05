"use client";

import { useEffect, useRef, useState } from "react";
import { X, MessageSquarePlus, Users, Search, MessageSquare, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/lib/utils";
import { useChatContext } from "@/components/chat/ChatProvider";
import {
  getOrCreateDirectConversation,
  getMyConversations,
  getOrgUsersForChat,
} from "@/server/actions/chat";
import type { ConversationListItem, OrgUserForChat } from "@/server/actions/chat";
import { NewChatModal } from "@/app/(app)/(guarded)/chat/_components/NewChatModal";
import { GroupChatModal } from "@/app/(app)/(guarded)/chat/_components/GroupChatModal";
import { toast } from "sonner";

function convDisplayName(c: ConversationListItem): string {
  if (c.type === "direct" && c.otherUser) {
    return `${c.otherUser.lastName} ${c.otherUser.firstName}`;
  }
  return c.name ?? "Групп чат";
}

function lastMsgPreview(c: ConversationListItem, currentUserId: string): string {
  if (!c.lastMessage) return "";
  const prefix = c.lastMessage.senderId === currentUserId ? "Та: " : "";
  if (c.lastMessage.type === "system") return c.lastMessage.content;
  if (c.lastMessage.type === "image") return `${prefix}🖼️ Зураг`;
  if (c.lastMessage.type === "file")  return `${prefix}📎 Файл`;
  return `${prefix}${c.lastMessage.content}`;
}

function shortTime(iso: string): string {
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

export function ChatListPanel() {
  const {
    conversations,
    currentUserId,
    onlineUsers,
    soundEnabled,
    setSoundEnabled,
    panelOpen,
    setPanelOpen,
    openChatWindow,
    setConversations,
  } = useChatContext();

  const [search,     setSearch]     = useState("");
  const [orgUsers,   setOrgUsers]   = useState<OrgUserForChat[]>([]);
  const [directOpen, setDirectOpen] = useState(false);
  const [groupOpen,  setGroupOpen]  = useState(false);
  const usersLoadedRef = useRef(false);

  useEffect(() => {
    if (panelOpen && !usersLoadedRef.current) {
      usersLoadedRef.current = true;
      getOrgUsersForChat().then((r) => {
        if (r.ok) setOrgUsers(r.data);
      });
    }
  }, [panelOpen]);

  const filtered = conversations.filter((c) =>
    convDisplayName(c).toLowerCase().includes(search.toLowerCase())
  );

  async function handleStartDirect(userId: string) {
    setDirectOpen(false);
    const result = await getOrCreateDirectConversation(userId);
    if (!result.ok) { toast.error(result.error); return; }
    const { conversationId, isNew } = result.data;
    if (isNew) {
      const user = orgUsers.find((u) => u.id === userId);
      if (user) {
        setConversations((prev) =>
          prev.some((c) => c.id === conversationId)
            ? prev
            : [
                {
                  id:          conversationId,
                  type:        "direct",
                  name:        null,
                  otherUser:   {
                    id:        user.id,
                    firstName: user.firstName,
                    lastName:  user.lastName,
                    avatarUrl: user.avatarUrl,
                    tierColor: user.tierColor,
                    tierIcon:  user.tierIcon,
                  },
                  lastMessage: null,
                  unreadCount: 0,
                  updatedAt:   new Date().toISOString(),
                },
                ...prev,
              ]
        );
      }
    }
    openChatWindow(conversationId);
    setPanelOpen(false);
  }

  async function handleGroupCreated(convId: string) {
    setGroupOpen(false);
    const r = await getMyConversations();
    if (r.ok) setConversations(r.data);
    openChatWindow(convId);
    setPanelOpen(false);
  }

  return (
    <>
      {/* Backdrop */}
      {panelOpen && (
        <div className="fixed inset-0 z-50" onClick={() => setPanelOpen(false)} />
      )}

      {/* Panel */}
      <div
        className={cn(
          "fixed top-0 right-0 h-full w-80 z-55 bg-card border-l border-border shadow-2xl flex flex-col transition-transform duration-200 ease-in-out",
          panelOpen ? "translate-x-0" : "translate-x-full"
        )}
        style={{ zIndex: 55 }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-border shrink-0">
          <h2 className="text-sm font-semibold text-foreground">Чат</h2>
          <div className="flex items-center gap-1">
            {/* Sound toggle */}
            <button
              onClick={() => setSoundEnabled(!soundEnabled)}
              title={soundEnabled ? "Дуу унтраах" : "Дуу асаах"}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              {soundEnabled
                ? <Volume2 className="h-4 w-4" />
                : <VolumeX  className="h-4 w-4 text-muted-foreground/50" />
              }
            </button>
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
            <button
              onClick={() => setPanelOpen(false)}
              title="Хаах"
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Search */}
        <div className="px-3 py-2 border-b border-border shrink-0">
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

        {/* Conversation list */}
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
              const name         = convDisplayName(conv);
              const avatarInitial = conv.type === "direct" && conv.otherUser
                ? conv.otherUser.firstName.charAt(0).toUpperCase()
                : (conv.name ?? "Г").charAt(0).toUpperCase();
              const preview   = lastMsgPreview(conv, currentUserId);
              const isOnline  = conv.type === "direct" && conv.otherUser
                ? onlineUsers.has(conv.otherUser.id)
                : false;

              return (
                <button
                  key={conv.id}
                  onClick={() => { openChatWindow(conv.id); setPanelOpen(false); }}
                  className="w-full flex items-start gap-3 px-3 py-3 text-left transition-colors hover:bg-muted/50"
                >
                  {/* Avatar with online dot */}
                  <div className="relative mt-0.5 shrink-0">
                    <div
                      className={cn(
                        "h-9 w-9 rounded-full overflow-hidden",
                        conv.type === "group"
                          ? "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400 flex items-center justify-center"
                          : conv.otherUser?.avatarUrl
                            ? ""
                            : "bg-primary/15 text-primary flex items-center justify-center"
                      )}
                    >
                      {conv.type === "group"
                        ? <Users className="h-4 w-4" />
                        : conv.otherUser?.avatarUrl
                          ? <img src={conv.otherUser.avatarUrl} alt="" className="h-full w-full object-cover" />
                          : <span className="text-sm font-semibold">{avatarInitial}</span>
                      }
                    </div>
                    {isOnline && (
                      <span className="absolute -bottom-0.5 -right-0.5 h-3 w-3 rounded-full bg-green-500 border-2 border-card" />
                    )}
                  </div>

                  {/* Info */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-1">
                      <span
                        className={cn(
                          "text-sm truncate",
                          conv.unreadCount > 0
                            ? "font-semibold text-foreground"
                            : "font-medium text-foreground"
                        )}
                      >
                        {name}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {conv.lastMessage && (
                          <span className="text-[10px] text-muted-foreground">
                            {shortTime(conv.lastMessage.createdAt)}
                          </span>
                        )}
                        {conv.unreadCount > 0 && (
                          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-[9px] font-semibold text-primary-foreground">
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
      </div>

      <NewChatModal
        open={directOpen}
        onClose={() => setDirectOpen(false)}
        users={orgUsers}
        onlineUsers={onlineUsers}
        onSelect={handleStartDirect}
      />
      <GroupChatModal
        open={groupOpen}
        onClose={() => setGroupOpen(false)}
        users={orgUsers}
        onCreated={handleGroupCreated}
      />
    </>
  );
}
