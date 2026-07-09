"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Minus, X, Send, Smile, Reply, Pencil, Trash2, Users, Check,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { useChatContext } from "@/components/chat/ChatProvider";
import {
  getMessages,
  markAsRead,
  sendMessage,
  editMessage,
  deleteMessage,
  sendTyping,
  toggleReaction,
} from "@/server/actions/chat";
import type { MessageItem, ReplyPreview } from "@/server/actions/chat";
import type { ChatSSEPayload } from "@/hooks/use-chat-sse";
import { toast } from "sonner";
import { ReactionBar } from "@/app/(app)/(guarded)/chat/_components/ReactionBar";
import { EMOJI_CATEGORIES } from "@/app/(app)/(guarded)/chat/_components/emoji-categories";

const WINDOW_WIDTH = 316;
const WINDOW_GAP   = 8;
const FREQUENT     = EMOJI_CATEGORIES.find((c) => c.id === "frequent")?.emojis ?? [];

interface Props {
  conversationId: string;
  index: number;
  total: number;
}

type TypingUser = { userId: string; name: string };

function formatTime(iso: string): string {
  const dt = new Date(iso);
  return `${String(dt.getHours()).padStart(2, "0")}:${String(dt.getMinutes()).padStart(2, "0")}`;
}

function convDisplayName(c: {
  type: string;
  name: string | null;
  otherUser?: { firstName: string; lastName: string } | null;
}): string {
  if (c.type === "direct" && c.otherUser) {
    return `${c.otherUser.lastName} ${c.otherUser.firstName}`;
  }
  return c.name ?? "Групп чат";
}

export function MiniChatWindow({ conversationId, index, total }: Props) {
  const {
    conversations,
    currentUserId,
    subscribeSSE,
    setConversations,
    closeChatWindow,
    minimizedWindows,
    toggleMinimizeWindow,
  } = useChatContext();

  const conv        = conversations.find((c) => c.id === conversationId) ?? null;
  const isMinimized = minimizedWindows.has(conversationId);

  // Keep a ref for use inside async SSE callbacks
  const minimizedRef = useRef(isMinimized);
  minimizedRef.current = isMinimized;

  const [messages,           setMessages]           = useState<MessageItem[]>([]);
  const [loading,            setLoading]            = useState(true);
  const [content,            setContent]            = useState("");
  const [isSending,          setIsSending]          = useState(false);
  const [typingUsers,        setTypingUsers]        = useState<TypingUser[]>([]);
  const [replyingTo,         setReplyingTo]         = useState<ReplyPreview | null>(null);
  const [editingId,          setEditingId]          = useState<string | null>(null);
  const [editContent,        setEditContent]        = useState("");
  const [hoverMsgId,         setHoverMsgId]         = useState<string | null>(null);
  const [emojiOpen,          setEmojiOpen]          = useState(false);
  const [reactionMsgId,      setReactionMsgId]      = useState<string | null>(null);

  const scrollRef        = useRef<HTMLDivElement>(null);
  const inputRef         = useRef<HTMLTextAreaElement>(null);
  const typingTimers     = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastTypingSent   = useRef(0);
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;

  // right offset — newest (last in array) window is rightmost
  const rightOffset = 16 + (total - 1 - index) * (WINDOW_WIDTH + WINDOW_GAP);

  // ── Load messages on mount ──────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    getMessages(conversationId).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (r.ok) setMessages(r.data.messages);
    });
    void markAsRead(conversationId);
    setConversations((prev) =>
      prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
    );
    return () => { cancelled = true; };
  }, [conversationId, setConversations]);

  // ── Mark as read when un-minimizing ────────────────────────────────
  useEffect(() => {
    if (!isMinimized && !document.hidden) {
      void markAsRead(conversationId);
      setConversations((prev) =>
        prev.map((c) => (c.id === conversationId ? { ...c, unreadCount: 0 } : c))
      );
    }
  }, [isMinimized, conversationId, setConversations]);

  // ── Cleanup typing timers on unmount ────────────────────────────────
  useEffect(() => {
    const timers = typingTimers.current;
    return () => {
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  // ── Auto-scroll to bottom ───────────────────────────────────────────
  useEffect(() => {
    if (!isMinimized && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, isMinimized]);

  // ── SSE subscription ────────────────────────────────────────────────
  const handleSSE = useCallback(
    (payload: ChatSSEPayload) => {
      const cid = conversationIdRef.current;
      switch (payload.type) {
        case "new_message": {
          if (payload.conversationId !== cid) break;
          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.message.id)) return prev;
            return [...prev, payload.message];
          });
          // Clear typing for sender
          const sid = payload.message.senderId;
          const t   = typingTimers.current.get(sid);
          if (t) { clearTimeout(t); typingTimers.current.delete(sid); }
          setTypingUsers((prev) => prev.filter((u) => u.userId !== sid));
          // Mark as read only when window is visible
          if (!minimizedRef.current && !document.hidden) {
            void markAsRead(cid);
            setConversations((prev) =>
              prev.map((c) => (c.id === cid ? { ...c, unreadCount: 0 } : c))
            );
          }
          break;
        }
        case "message_edited": {
          if (payload.conversationId !== cid) break;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === payload.messageId
                ? { ...m, content: payload.content, editedAt: payload.editedAt }
                : m
            )
          );
          break;
        }
        case "message_deleted": {
          if (payload.conversationId !== cid) break;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === payload.messageId
                ? { ...m, deletedAt: new Date().toISOString(), content: "", editedAt: null, attachments: [], reactions: [] }
                : m
            )
          );
          break;
        }
        case "typing": {
          if (payload.conversationId !== cid) break;
          if (payload.userId === currentUserId) break;
          const name = `${payload.lastName} ${payload.firstName}`;
          const uid  = payload.userId;
          setTypingUsers((prev) => {
            if (prev.some((u) => u.userId === uid)) return prev;
            return [...prev, { userId: uid, name }];
          });
          const existing = typingTimers.current.get(uid);
          if (existing) clearTimeout(existing);
          typingTimers.current.set(uid, setTimeout(() => {
            setTypingUsers((prev) => prev.filter((u) => u.userId !== uid));
            typingTimers.current.delete(uid);
          }, 4000));
          break;
        }
        case "reaction_update": {
          if (payload.conversationId !== cid) break;
          setMessages((prev) =>
            prev.map((m) =>
              m.id === payload.messageId ? { ...m, reactions: payload.reactions } : m
            )
          );
          break;
        }
      }
    },
    [currentUserId, setConversations]
  );

  useEffect(() => {
    return subscribeSSE(handleSSE);
  }, [subscribeSSE, handleSSE]);

  // ── Mark as read on tab visibility change ──────────────────────────
  useEffect(() => {
    function onVisibility() {
      if (!document.hidden && !minimizedRef.current) {
        void markAsRead(conversationIdRef.current);
        setConversations((prev) =>
          prev.map((c) =>
            c.id === conversationIdRef.current ? { ...c, unreadCount: 0 } : c
          )
        );
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [setConversations]);

  // ── Send message ────────────────────────────────────────────────────
  async function handleSend() {
    const text = content.trim();
    if (!text || isSending) return;
    setIsSending(true);
    const reply = replyingTo;
    setReplyingTo(null);
    setContent("");
    const result = await sendMessage(conversationId, text, undefined, reply?.id);
    setIsSending(false);
    if (!result.ok) {
      toast.error(result.error);
      setContent(text);
      return;
    }
    setMessages((prev) => {
      if (prev.some((m) => m.id === result.data.id)) return prev;
      return [...prev, result.data];
    });
    setConversations((prev) =>
      prev.map((c) =>
        c.id === conversationId
          ? {
              ...c,
              lastMessage: {
                content:   result.data.content,
                type:      result.data.type,
                createdAt: result.data.createdAt,
                senderId:  result.data.senderId,
              },
              updatedAt: result.data.createdAt,
            }
          : c
      )
    );
  }

  // ── Save edit ────────────────────────────────────────────────────────
  async function saveEdit() {
    if (!editingId || !editContent.trim()) return;
    const result = await editMessage(editingId, editContent.trim());
    if (!result.ok) { toast.error(result.error); return; }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === editingId
          ? { ...m, content: editContent.trim(), editedAt: result.data.editedAt }
          : m
      )
    );
    setEditingId(null);
    setEditContent("");
  }

  // ── Delete message ──────────────────────────────────────────────────
  async function handleDelete(msgId: string) {
    const result = await deleteMessage(msgId);
    if (!result.ok) { toast.error(result.error); return; }
    setMessages((prev) =>
      prev.map((m) =>
        m.id === msgId
          ? { ...m, deletedAt: new Date().toISOString(), content: "", editedAt: null, attachments: [], reactions: [] }
          : m
      )
    );
  }

  // ── Toggle reaction ─────────────────────────────────────────────────
  async function handleReaction(msgId: string, emoji: string) {
    setReactionMsgId(null);
    const result = await toggleReaction(msgId, emoji);
    if (!result.ok) { toast.error(result.error); return; }
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, reactions: result.data.reactions } : m))
    );
  }

  // ── Keyboard ────────────────────────────────────────────────────────
  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      if (editingId) { void saveEdit(); return; }
      void handleSend();
    }
    if (e.key === "Escape") {
      if (editingId)   { setEditingId(null); setEditContent(""); return; }
      if (replyingTo)  { setReplyingTo(null); return; }
      if (emojiOpen)   { setEmojiOpen(false); return; }
    }
    // Throttled typing event
    const now = Date.now();
    if (now - lastTypingSent.current > 3000) {
      lastTypingSent.current = now;
      void sendTyping(conversationId);
    }
  }

  if (!conv) return null;

  const displayName = convDisplayName(conv);
  const initial     = displayName.charAt(0).toUpperCase();

  return (
    <div
      style={{
        position: "fixed",
        bottom:   0,
        right:    rightOffset,
        width:    WINDOW_WIDTH,
        zIndex:   40,
      }}
      className="flex flex-col rounded-t-xl shadow-2xl border border-border bg-card overflow-hidden"
    >
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div
        className="flex items-center gap-2 px-3 py-2.5 bg-primary text-primary-foreground shrink-0 select-none cursor-pointer"
        onClick={() => toggleMinimizeWindow(conversationId)}
      >
        <div className="h-7 w-7 rounded-full bg-white/20 flex items-center justify-center shrink-0">
          {conv.type === "group"
            ? <Users className="h-3.5 w-3.5" />
            : <span className="text-xs font-semibold">{initial}</span>
          }
        </div>
        <span className="flex-1 text-sm font-medium truncate">{displayName}</span>
        {isMinimized && conv.unreadCount > 0 && (
          <span className="flex h-4 min-w-4 items-center justify-center rounded-full bg-destructive text-[9px] font-semibold text-destructive-foreground px-1">
            {conv.unreadCount > 99 ? "99+" : conv.unreadCount}
          </span>
        )}
        <button
          onClick={(e) => { e.stopPropagation(); toggleMinimizeWindow(conversationId); }}
          className="hover:bg-white/20 rounded p-0.5 transition-colors"
          title={isMinimized ? "Нээх" : "Жижигсгэх"}
        >
          <Minus className="h-3.5 w-3.5" />
        </button>
        <button
          onClick={(e) => { e.stopPropagation(); closeChatWindow(conversationId); }}
          className="hover:bg-white/20 rounded p-0.5 transition-colors"
          title="Хаах"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* ── Body (hidden when minimized) ────────────────────────────── */}
      {!isMinimized && (
        <>
          {/* Messages */}
          <div
            ref={scrollRef}
            className="overflow-y-auto px-2 py-2 space-y-2"
            style={{ height: 300 }}
          >
            {loading ? (
              <div className="flex items-center justify-center h-full">
                <p className="text-xs text-muted-foreground">Уншиж байна...</p>
              </div>
            ) : messages.length === 0 ? (
              <div className="flex items-center justify-center h-full">
                <p className="text-xs text-muted-foreground text-center leading-relaxed">
                  Мессеж байхгүй.<br />Анхны мессежийг илгээнэ үү.
                </p>
              </div>
            ) : (
              messages.map((msg) => {
                const isMine   = msg.senderId === currentUserId;
                const isDeleted = !!msg.deletedAt;

                return (
                  <div
                    key={msg.id}
                    className={cn("flex flex-col group/msg", isMine ? "items-end" : "items-start")}
                    onMouseEnter={() => setHoverMsgId(msg.id)}
                    onMouseLeave={() => {
                      setHoverMsgId(null);
                      if (reactionMsgId === msg.id) setReactionMsgId(null);
                    }}
                  >
                    {/* Sender name (others, group only) */}
                    {!isMine && conv.type === "group" && (
                      <span className="text-[10px] text-muted-foreground mb-0.5 ml-1">
                        {msg.senderLastName} {msg.senderFirstName}
                      </span>
                    )}

                    {/* Reply preview */}
                    {msg.replyToMessage && !isDeleted && (
                      <div
                        className={cn(
                          "mb-0.5 px-2 py-1 rounded text-[10px] border-l-2 bg-muted/60 max-w-[220px]",
                          isMine ? "border-primary/50" : "border-muted-foreground/30"
                        )}
                      >
                        <span className="font-medium text-primary">
                          {msg.replyToMessage.senderLastName} {msg.replyToMessage.senderFirstName}:{" "}
                        </span>
                        <span className="text-muted-foreground line-clamp-1">{msg.replyToMessage.content}</span>
                      </div>
                    )}

                    {/* Bubble row */}
                    <div className="flex items-end gap-1">
                      {/* Hover actions — own messages: left of bubble; others: right */}
                      {hoverMsgId === msg.id && !isDeleted && (
                        <div
                          className={cn(
                            "flex items-center gap-0.5",
                            isMine ? "order-first" : "order-last"
                          )}
                        >
                          {/* Reaction picker trigger */}
                          <div className="relative">
                            <button
                              onClick={() =>
                                setReactionMsgId(reactionMsgId === msg.id ? null : msg.id)
                              }
                              className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                              title="Emoji"
                            >
                              <Smile className="h-3 w-3" />
                            </button>
                            {reactionMsgId === msg.id && (
                              <div
                                className={cn(
                                  "absolute bottom-6 z-50 bg-popover border border-border rounded-lg shadow-lg p-1.5 flex flex-wrap gap-0.5",
                                  isMine ? "right-0" : "left-0"
                                )}
                                style={{ width: 152 }}
                              >
                                {FREQUENT.map((em) => (
                                  <button
                                    key={em}
                                    onClick={() => void handleReaction(msg.id, em)}
                                    className="text-base hover:scale-125 transition-transform leading-none p-0.5 rounded hover:bg-muted"
                                  >
                                    {em}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Reply */}
                          <button
                            onClick={() => {
                              setReplyingTo({
                                id:              msg.id,
                                content:         msg.content,
                                senderFirstName: msg.senderFirstName,
                                senderLastName:  msg.senderLastName,
                              });
                              inputRef.current?.focus();
                            }}
                            className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                            title="Хариулах"
                          >
                            <Reply className="h-3 w-3" />
                          </button>

                          {/* Edit (own) */}
                          {isMine && (
                            <button
                              onClick={() => {
                                setEditingId(msg.id);
                                setEditContent(msg.content);
                                inputRef.current?.focus();
                              }}
                              className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                              title="Засах"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                          )}

                          {/* Delete (own) */}
                          {isMine && (
                            <button
                              onClick={() => void handleDelete(msg.id)}
                              className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                              title="Устгах"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      )}

                      {/* Message bubble */}
                      <div
                        className={cn(
                          "max-w-[200px] rounded-xl px-2.5 py-1.5 text-xs leading-relaxed break-words",
                          isDeleted
                            ? "bg-muted text-muted-foreground italic"
                            : isMine
                            ? "bg-primary text-primary-foreground"
                            : "bg-muted text-foreground"
                        )}
                      >
                        {isDeleted ? "🗑 Устгагдсан мессеж" : msg.content}
                        {msg.editedAt && !isDeleted && (
                          <span className="ml-1 text-[9px] opacity-60">(засагдсан)</span>
                        )}
                      </div>
                    </div>

                    {/* Reactions */}
                    {msg.reactions.length > 0 && !isDeleted && (
                      <div className="mt-0.5">
                        <ReactionBar
                          messageId={msg.id}
                          reactions={msg.reactions}
                          currentUserId={currentUserId}
                          isMine={isMine}
                          onToggle={(msgId, emoji) => void handleReaction(msgId, emoji)}
                        />
                      </div>
                    )}

                    {/* Timestamp */}
                    <span className="text-[9px] text-muted-foreground mt-0.5 px-1">
                      {formatTime(msg.createdAt)}
                    </span>
                  </div>
                );
              })
            )}
          </div>

          {/* Typing indicator */}
          {typingUsers.length > 0 && (
            <div className="px-3 py-1 text-[10px] text-muted-foreground shrink-0">
              {typingUsers.map((u) => u.name).join(", ")} бичиж байна...
            </div>
          )}

          {/* Reply bar */}
          {replyingTo && !editingId && (
            <div className="flex items-start gap-2 px-3 py-1.5 bg-muted/50 border-t border-border shrink-0">
              <div className="flex-1 min-w-0">
                <p className="text-[10px] font-medium text-primary truncate">
                  {replyingTo.senderLastName} {replyingTo.senderFirstName}
                </p>
                <p className="text-[10px] text-muted-foreground line-clamp-1">
                  {replyingTo.content}
                </p>
              </div>
              <button
                onClick={() => setReplyingTo(null)}
                className="text-muted-foreground hover:text-foreground mt-0.5 shrink-0"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* Edit bar */}
          {editingId && (
            <div className="flex items-center gap-1 px-3 py-1.5 bg-amber-50 dark:bg-amber-900/20 border-t border-border shrink-0">
              <Pencil className="h-3 w-3 text-amber-600 shrink-0" />
              <span className="text-[10px] text-amber-700 dark:text-amber-400 flex-1">
                Мессеж засаж байна
              </span>
              <button
                onClick={() => { setEditingId(null); setEditContent(""); }}
                className="text-muted-foreground hover:text-foreground"
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          )}

          {/* ── Input bar ─────────────────────────────────────────────── */}
          <div className="flex items-end gap-1 px-2 py-2 border-t border-border shrink-0">
            {/* Emoji insert */}
            <div className="relative shrink-0">
              <button
                onClick={() => setEmojiOpen((o) => !o)}
                className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                title="Emoji"
              >
                <Smile className="h-4 w-4" />
              </button>
              {emojiOpen && (
                <div
                  className="absolute bottom-8 left-0 z-50 bg-popover border border-border rounded-lg shadow-lg p-2 flex flex-wrap gap-1"
                  style={{ width: 200 }}
                >
                  {FREQUENT.map((em) => (
                    <button
                      key={em}
                      onClick={() => {
                        const ta    = inputRef.current;
                        const value = editingId ? editContent : content;
                        if (ta) {
                          const start = ta.selectionStart ?? value.length;
                          const end   = ta.selectionEnd   ?? value.length;
                          const next  = value.slice(0, start) + em + value.slice(end);
                          if (editingId) setEditContent(next);
                          else setContent(next);
                          setTimeout(() => {
                            ta.selectionStart = ta.selectionEnd = start + [...em].length;
                            ta.focus();
                          }, 0);
                        } else {
                          if (editingId) setEditContent((c) => c + em);
                          else setContent((c) => c + em);
                        }
                        setEmojiOpen(false);
                      }}
                      className="text-base hover:scale-125 transition-transform leading-none p-0.5 rounded hover:bg-muted"
                    >
                      {em}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Text input */}
            <textarea
              ref={inputRef}
              value={editingId ? editContent : content}
              onChange={(e) =>
                editingId ? setEditContent(e.target.value) : setContent(e.target.value)
              }
              onKeyDown={handleKeyDown}
              placeholder={editingId ? "Засах..." : "Мессеж бичих..."}
              rows={1}
              className="flex-1 resize-none rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30 max-h-16 overflow-y-auto"
              style={{ minHeight: "30px" }}
            />

            {/* Send / Save */}
            <button
              onClick={() => (editingId ? void saveEdit() : void handleSend())}
              disabled={editingId ? !editContent.trim() : !content.trim() || isSending}
              className="h-7 w-7 flex items-center justify-center rounded bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
              title={editingId ? "Хадгалах" : "Илгээх"}
            >
              {editingId ? <Check className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
