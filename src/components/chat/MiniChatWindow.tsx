"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Minus, X, Send, Smile, Reply, Pencil, Trash2, Users, Check,
  Paperclip, FileText, Download,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isEmojiOnly, countEmoji } from "@/lib/utils/emoji";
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
import { getGroupMembers } from "@/server/actions/chat-group";
import { deleteChatFile } from "@/server/actions/chat-upload";
import { uploadViaRoute } from "@/lib/storage/upload-client";
import type { MessageItem, ReplyPreview } from "@/server/actions/chat";
import type { MessageMention } from "@/db/schema/chat";
import type { ChatSSEPayload } from "@/hooks/use-chat-sse";
import { toast } from "sonner";
import { ReactionBar } from "@/app/(app)/(guarded)/chat/_components/ReactionBar";
import { EMOJI_CATEGORIES } from "@/app/(app)/(guarded)/chat/_components/emoji-categories";
import {
  type MentionCandidate, type PendingChatFile, getMentionToken, renderMentionContent,
  formatFileSize, filterMentions, prepareChatFile, extractImageFromClipboard,
} from "@/app/(app)/(guarded)/chat/_components/message-utils";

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
    onlineUsers,
    subscribeSSE,
    setConversations,
    closeChatWindow,
    toggleMinimizeWindow,
  } = useChatContext();

  const conv = conversations.find((c) => c.id === conversationId) ?? null;

  const [messages,           setMessages]           = useState<MessageItem[]>([]);
  const [loading,            setLoading]            = useState(true);
  const [hasMore,            setHasMore]            = useState(false);
  const [loadingMore,        setLoadingMore]        = useState(false);
  const [content,            setContent]            = useState("");
  const [isSending,          setIsSending]          = useState(false);
  const [typingUsers,        setTypingUsers]        = useState<TypingUser[]>([]);
  const [replyingTo,         setReplyingTo]         = useState<ReplyPreview | null>(null);
  const [editingId,          setEditingId]          = useState<string | null>(null);
  const [editContent,        setEditContent]        = useState("");
  const [hoverMsgId,         setHoverMsgId]         = useState<string | null>(null);
  const [emojiOpen,          setEmojiOpen]          = useState(false);
  const [reactionMsgId,      setReactionMsgId]      = useState<string | null>(null);
  // Read receipts: tracks other members' lastReadAt timestamps
  const [otherMemberReads,   setOtherMemberReads]   = useState<Record<string, string | null>>({});

  // File attach
  const [pendingFile,        setPendingFile]        = useState<PendingChatFile | null>(null);
  const [uploading,          setUploading]          = useState(false);
  const [lightboxUrl,        setLightboxUrl]        = useState<string | null>(null);

  // @mention autocomplete
  const [mentionQuery,       setMentionQuery]       = useState<string | null>(null);
  const [mentionIndex,       setMentionIndex]       = useState(0);
  const [pendingMentions,    setPendingMentions]    = useState<MessageMention[]>([]);
  const [groupMembers,       setGroupMembers]       = useState<MentionCandidate[]>([]);

  const scrollRef         = useRef<HTMLDivElement>(null);
  const inputRef          = useRef<HTMLTextAreaElement>(null);
  const fileInputRef      = useRef<HTMLInputElement>(null);
  const isMountedRef      = useRef(true);
  const typingTimers      = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const lastTypingSent    = useRef(0);
  const lastMarkReadAt    = useRef(0);        // throttle markAsRead to once / 3s
  const hasLoadedRef      = useRef(false);    // true after initial getMessages completes
  const newMsgIdsRef      = useRef<Set<string>>(new Set()); // SSE-received msg IDs → animate
  const conversationIdRef = useRef(conversationId);
  conversationIdRef.current = conversationId;
  const cursorRef          = useRef<string | null>(null);
  // Set before loadMore prepend so scroll anchor can restore position after re-render
  const anchorScrollHeight = useRef<number | null>(null);

  // Throttled markAsRead — avoids 2 DB queries + N SSE emits on every incoming message
  function markRead(convId = conversationIdRef.current) {
    const now = Date.now();
    if (now - lastMarkReadAt.current < 3000) return;
    lastMarkReadAt.current = now;
    void markAsRead(convId);
    setConversations((prev) =>
      prev.map((c) => (c.id === convId ? { ...c, unreadCount: 0 } : c))
    );
  }

  // rightmost window = index 0 of fullWindows → rightmost position
  const rightOffset = 16 + (total - 1 - index) * (WINDOW_WIDTH + WINDOW_GAP);

  // ── Load messages on mount ──────────────────────────────────────────
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setHasMore(false);
    setLoadingMore(false);
    hasLoadedRef.current = false;
    newMsgIdsRef.current = new Set();
    cursorRef.current = null;
    anchorScrollHeight.current = null;
    getMessages(conversationId).then((r) => {
      if (cancelled) return;
      setLoading(false);
      if (r.ok) {
        setMessages(r.data.messages);
        setOtherMemberReads(r.data.memberLastReadAt);
        setHasMore(r.data.hasMore);
        cursorRef.current = r.data.messages[0]?.createdAt ?? null;
        hasLoadedRef.current = true;
      }
    });
    // Immediate mark-as-read on open — bypass throttle for initial mount
    lastMarkReadAt.current = 0;
    markRead(conversationId);
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId]);

  // ── Cleanup on unmount ──────────────────────────────────────────────
  useEffect(() => {
    isMountedRef.current = true;
    const timers = typingTimers.current;
    return () => {
      isMountedRef.current = false;
      for (const t of timers.values()) clearTimeout(t);
      timers.clear();
    };
  }, []);

  // ── Auto-scroll: restore anchor after prepend, else scroll to bottom ─
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (anchorScrollHeight.current !== null) {
      el.scrollTop += el.scrollHeight - anchorScrollHeight.current;
      anchorScrollHeight.current = null;
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [messages]);

  // ── Load more (older messages) ─────────────────────────────────────
  async function doLoadMore() {
    if (!cursorRef.current || loadingMore || !hasMore) return;
    const el = scrollRef.current;
    if (el) anchorScrollHeight.current = el.scrollHeight;
    setLoadingMore(true);
    const result = await getMessages(conversationId, cursorRef.current);
    if (!isMountedRef.current) return;
    setLoadingMore(false);
    if (result.ok) {
      if (result.data.messages.length === 0) {
        anchorScrollHeight.current = null;
        setHasMore(false);
        return;
      }
      setMessages((prev) => [...result.data.messages, ...prev]);
      setHasMore(result.data.hasMore);
      cursorRef.current = result.data.messages[0].createdAt;
    } else {
      anchorScrollHeight.current = null;
      toast.error(result.error);
    }
  }

  function handleScrollArea(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    if (el.scrollTop < 60 && hasMore && !loadingMore && anchorScrollHeight.current === null) {
      void doLoadMore();
    }
  }

  // ── SSE subscription ────────────────────────────────────────────────
  const handleSSE = useCallback(
    (payload: ChatSSEPayload) => {
      const cid = conversationIdRef.current;
      switch (payload.type) {
        case "new_message": {
          if (payload.conversationId !== cid) break;
          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.message.id)) return prev;
            // Mark as animatable only after initial load
            if (hasLoadedRef.current) newMsgIdsRef.current.add(payload.message.id);
            return [...prev, payload.message];
          });
          const sid = payload.message.senderId;
          const t   = typingTimers.current.get(sid);
          if (t) { clearTimeout(t); typingTimers.current.delete(sid); }
          setTypingUsers((prev) => prev.filter((u) => u.userId !== sid));
          if (!document.hidden) markRead(cid);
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
        case "read_receipt": {
          if (payload.conversationId !== cid) break;
          setOtherMemberReads((prev) => ({ ...prev, [payload.userId]: payload.lastReadAt }));
          break;
        }
      }
    },
    [currentUserId, setConversations]
  );

  useEffect(() => {
    return subscribeSSE(handleSSE);
  }, [subscribeSSE, handleSSE]);

  // Load group members for @mention autocomplete (direct chats use the other user)
  useEffect(() => {
    if (conv?.type === "group") {
      getGroupMembers(conversationId).then((res) => {
        if (res.ok) {
          setGroupMembers(
            res.data
              .filter((m) => m.userId !== currentUserId)
              .map((m) => ({ id: m.userId, label: `${m.lastName} ${m.firstName}`, avatarUrl: m.avatarUrl }))
          );
        }
      });
    } else {
      setGroupMembers([]);
    }
    // Reset composer transient state when switching conversation
    setPendingMentions([]);
    setMentionQuery(null);
    setPendingFile(null);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationId, conv?.type, currentUserId]);

  // Close lightbox on Escape
  useEffect(() => {
    if (!lightboxUrl) return;
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") setLightboxUrl(null); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [lightboxUrl]);

  // ── Mark as read on tab visibility change ──────────────────────────
  useEffect(() => {
    function onVisibility() {
      if (!document.hidden) markRead();
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ── Compute last read message ID (for read receipt indicator) ───────
  const lastReadMsgId = useMemo(() => {
    if (!conv || conv.type !== "direct" || !conv.otherUser) return null;
    const lastReadStr = otherMemberReads[conv.otherUser.id];
    if (!lastReadStr) return null;
    const lastReadDate = new Date(lastReadStr);
    let result: string | null = null;
    for (const msg of messages) {
      if (msg.senderId === currentUserId && !msg.deletedAt && new Date(msg.createdAt) <= lastReadDate) {
        result = msg.id;
      }
    }
    return result;
  }, [messages, otherMemberReads, conv, currentUserId]);

  // ── @mention + file helpers ─────────────────────────────────────────
  const mentionCandidates: MentionCandidate[] = useMemo(() => {
    if (!conv) return [];
    if (conv.type === "group") {
      return [{ id: "everyone", label: "бүгд", avatarUrl: null }, ...groupMembers];
    }
    if (conv.otherUser) {
      const o = conv.otherUser;
      return [{ id: o.id, label: `${o.lastName} ${o.firstName}`, avatarUrl: o.avatarUrl }];
    }
    return [];
  }, [conv, groupMembers]);

  const filteredMentions = useMemo(
    () => (mentionQuery === null ? [] : filterMentions(mentionCandidates, mentionQuery)),
    [mentionQuery, mentionCandidates]
  );

  function insertMention(cand: MentionCandidate) {
    const textarea = inputRef.current;
    const caret = textarea?.selectionStart ?? content.length;
    const token = getMentionToken(content, caret);
    if (!token) { setMentionQuery(null); return; }
    const before = content.slice(0, token.start);
    const after  = content.slice(caret);
    const insert = `@${cand.label} `;
    setContent(before + insert + after);
    setPendingMentions((prev) => prev.some((m) => m.id === cand.id) ? prev : [...prev, { id: cand.id, label: cand.label }]);
    setMentionQuery(null);
    const pos = (before + insert).length;
    requestAnimationFrame(() => { textarea?.focus(); textarea?.setSelectionRange(pos, pos); });
  }

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (fileInputRef.current) fileInputRef.current.value = "";
    if (!file) return;
    const prepared = prepareChatFile(file);
    if (!prepared.ok) { toast.error(prepared.error); return; }
    setPendingFile(prepared.pendingFile);
  }

  // Paste an image from the clipboard (Ctrl+V) → attach as a pending file.
  // Only in compose mode — editing an existing message can't add attachments.
  function handlePasteImage(e: React.ClipboardEvent<HTMLTextAreaElement>) {
    if (editingId) return;
    const image = extractImageFromClipboard(e);
    if (!image) return;
    e.preventDefault();
    const prepared = prepareChatFile(image);
    if (!prepared.ok) { toast.error(prepared.error); return; }
    setPendingFile((prev) => {
      if (prev?.previewUrl) URL.revokeObjectURL(prev.previewUrl);
      return prepared.pendingFile;
    });
  }

  function removePendingFile() {
    if (pendingFile?.previewUrl) URL.revokeObjectURL(pendingFile.previewUrl);
    setPendingFile(null);
  }

  // ── Send message ────────────────────────────────────────────────────
  async function handleSend() {
    if (isSending || uploading) return;
    const text = content.trim();
    if (!text && !pendingFile) return;

    const reply          = replyingTo;
    const mentionsToSend = pendingMentions.filter((m) => content.includes(`@${m.label}`));
    const fileToSend     = pendingFile;

    setContent("");
    setReplyingTo(null);
    setPendingMentions([]);
    setMentionQuery(null);
    setPendingFile(null);

    let attachments: Array<{ fileUrl: string; fileName: string; fileType: string; fileSize: number }> | undefined;
    if (fileToSend) {
      setUploading(true);
      // D-18: 6MB-аас том файл (клиент 10MB) — stream upload маршрут
      const up = await uploadViaRoute("chat", fileToSend.file);
      setUploading(false);
      if (!up.ok) {
        toast.error(up.error);
        setContent(text);
        setPendingFile(fileToSend);
        setPendingMentions(mentionsToSend);
        return;
      }
      const { url, fileName, mimeType, fileSize } = up.data;
      attachments = [{ fileUrl: url, fileName, fileType: mimeType, fileSize }];
      if (fileToSend.previewUrl) URL.revokeObjectURL(fileToSend.previewUrl);
    }

    setIsSending(true);
    // CHAT-002: a thrown action (network/server) must not leave the input disabled or drop the text
    const result = await sendMessage(conversationId, text, attachments, reply?.id, mentionsToSend)
      .catch(() => ({ ok: false as const, error: "Мессеж илгээхэд алдаа гарлаа." }));
    setIsSending(false);
    if (!result.ok) {
      toast.error(result.error);
      setContent(text);
      setPendingMentions(mentionsToSend);
      if (attachments?.[0]) void deleteChatFile(attachments[0].fileUrl);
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

  async function handleReaction(msgId: string, emoji: string) {
    setReactionMsgId(null);
    const result = await toggleReaction(msgId, emoji);
    if (!result.ok) { toast.error(result.error); return; }
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, reactions: result.data.reactions } : m))
    );
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // @mention navigation (compose mode only)
    if (!editingId && mentionQuery !== null && filteredMentions.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setMentionIndex((i) => Math.min(i + 1, filteredMentions.length - 1)); return; }
      if (e.key === "ArrowUp")   { e.preventDefault(); setMentionIndex((i) => Math.max(i - 1, 0)); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); insertMention(filteredMentions[mentionIndex]); return; }
      if (e.key === "Escape")    { e.preventDefault(); setMentionQuery(null); return; }
    }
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
    const now = Date.now();
    if (now - lastTypingSent.current > 3000) {
      lastTypingSent.current = now;
      void sendTyping(conversationId);
    }
  }

  if (!conv) return null;

  const displayName    = convDisplayName(conv);
  // firstName initial for direct, group name initial for group
  const avatarInitial  = conv.type === "direct" && conv.otherUser
    ? conv.otherUser.firstName.charAt(0).toUpperCase()
    : displayName.charAt(0).toUpperCase();
  const isDirectOnline = conv.type === "direct" && conv.otherUser
    ? onlineUsers.has(conv.otherUser.id)
    : false;

  return (
    <div
      style={{
        position: "fixed",
        bottom:   0,
        right:    rightOffset,
        width:    WINDOW_WIDTH,
        zIndex:   40,
      }}
      className="flex flex-col rounded-t-xl shadow-2xl border border-border bg-card overflow-hidden animate-chat-window"
    >
      {/* ── Header ──────────────────────────────────────────────────── */}
      <div
        className="flex items-center gap-2 px-3 py-2.5 bg-primary text-primary-foreground shrink-0 select-none cursor-pointer"
        onClick={() => toggleMinimizeWindow(conversationId)}
      >
        {/* Avatar with online dot */}
        <div className="relative h-7 w-7 shrink-0">
          <div className={cn(
            "h-7 w-7 rounded-full overflow-hidden",
            (conv.type !== "group" && conv.otherUser?.avatarUrl)
              ? ""
              : "bg-white/20 flex items-center justify-center"
          )}>
            {conv.type === "group"
              ? <Users className="h-3.5 w-3.5" />
              : conv.otherUser?.avatarUrl
                ? <img src={conv.otherUser.avatarUrl} alt="" className="h-full w-full object-cover" />
                : <span className="text-xs font-semibold">{avatarInitial}</span>
            }
          </div>
          {isDirectOnline && (
            <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-success border-2 border-primary" />
          )}
        </div>

        <span className="flex-1 text-sm font-medium truncate">{displayName}</span>

        <button
          onClick={(e) => { e.stopPropagation(); toggleMinimizeWindow(conversationId); }}
          className="hover:bg-white/20 rounded p-0.5 transition-colors"
          title="Жижигсгэх"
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

      {/* ── Messages ────────────────────────────────────────────────── */}
      <div
        ref={scrollRef}
        className="overflow-y-auto px-2 py-2 space-y-2"
        style={{ height: 300 }}
        onScroll={handleScrollArea}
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
          <>
            {loadingMore ? (
              <div className="flex justify-center py-2">
                <div className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : !hasMore ? (
              <div className="flex justify-center py-1">
                <span className="text-[10px] text-muted-foreground">— Эхлэл —</span>
              </div>
            ) : null}
          {messages.map((msg) => {
            if (msg.type === "system") {
              return (
                <div key={msg.id} className="flex justify-center">
                  <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground text-center max-w-[85%]">
                    {msg.content}
                  </span>
                </div>
              );
            }
            const isMine   = msg.senderId === currentUserId;
            const isDeleted = !!msg.deletedAt;

            return (
              <div
                key={msg.id}
                className={cn(
                  "flex flex-col group/msg",
                  isMine ? "items-end" : "items-start",
                  newMsgIdsRef.current.has(msg.id) && "msg-enter"
                )}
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
                  {/* Hover actions */}
                  {hoverMsgId === msg.id && !isDeleted && (
                    <div className={cn("flex items-center gap-0.5", isMine ? "order-first" : "order-last")}>
                      <div className="relative">
                        <button
                          onClick={() => setReactionMsgId(reactionMsgId === msg.id ? null : msg.id)}
                          className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                          title="Эможи"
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

                      {isMine && (
                        <button
                          onClick={() => void handleDelete(msg.id)}
                          className="h-5 w-5 flex items-center justify-center rounded text-muted-foreground hover:bg-destructive/10 hover:text-danger-emphasis transition-colors"
                          title="Устгах"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Message bubble */}
                  {(() => {
                    const eo = !isDeleted && msg.attachments.length === 0 && isEmojiOnly(msg.content ?? "");
                    const ec = eo ? countEmoji(msg.content!) : 0;
                    return (
                      <div
                        className={cn(
                          "break-words",
                          eo
                            ? cn("px-0.5 py-0 leading-none", ec === 1 ? "text-4xl" : "text-3xl")
                            : cn(
                                "max-w-[200px] rounded-xl px-2.5 py-1.5 text-xs leading-relaxed",
                                isDeleted
                                  ? "bg-muted text-muted-foreground italic"
                                  : isMine
                                  ? "bg-primary text-primary-foreground"
                                  : "bg-muted text-foreground"
                              )
                        )}
                      >
                        {isDeleted ? (
                          "🗑 Устгагдсан мессеж"
                        ) : (
                          <>
                            {msg.content && <span>{renderMentionContent(msg.content, msg.mentions, isMine)}</span>}
                            {msg.attachments.map((a) => (
                              <div key={a.id} className={msg.content ? "mt-1" : ""}>
                                {a.fileType.startsWith("image/") ? (
                                  <button type="button" onClick={() => setLightboxUrl(a.fileUrl)} className="block">
                                    <img
                                      src={a.fileUrl}
                                      alt={a.fileName}
                                      className="max-w-[170px] max-h-[170px] rounded-lg object-cover cursor-zoom-in hover:opacity-90 transition-opacity"
                                    />
                                  </button>
                                ) : (
                                  <a
                                    href={a.fileUrl}
                                    download={a.fileName}
                                    className={cn(
                                      "flex items-center gap-1.5 rounded-lg px-2 py-1.5 border transition-colors",
                                      isMine
                                        ? "border-primary-foreground/20 hover:bg-primary-foreground/10"
                                        : "border-border hover:bg-background/60"
                                    )}
                                  >
                                    <FileText className="h-3.5 w-3.5 shrink-0" />
                                    <span className="text-[11px] truncate max-w-[110px] flex-1">{a.fileName}</span>
                                    <Download className="h-3 w-3 shrink-0 opacity-70" />
                                  </a>
                                )}
                              </div>
                            ))}
                          </>
                        )}
                        {msg.editedAt && !isDeleted && !eo && (
                          <span className="ml-1 text-[9px] opacity-60">(засагдсан)</span>
                        )}
                      </div>
                    );
                  })()}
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

                {/* Timestamp + read receipt */}
                <div className="flex items-center gap-1 mt-0.5 px-1">
                  <span className="text-[9px] text-muted-foreground">
                    {formatTime(msg.createdAt)}
                  </span>
                  {isMine && !isDeleted && msg.id === lastReadMsgId && (
                    <span className="text-[9px] text-primary/70 flex items-center gap-0.5">
                      <Check className="h-2.5 w-2.5" />
                      <Check className="-ml-1.5 h-2.5 w-2.5" />
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          </>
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
          <button onClick={() => setReplyingTo(null)} className="text-muted-foreground hover:text-foreground mt-0.5 shrink-0">
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Edit bar */}
      {editingId && (
        <div className="flex items-center gap-1 px-3 py-1.5 bg-warning-subtle border-t border-border shrink-0">
          <Pencil className="h-3 w-3 text-warning shrink-0" />
          <span className="text-[10px] text-warning-emphasis flex-1">Мессеж засаж байна</span>
          <button onClick={() => { setEditingId(null); setEditContent(""); }} className="text-muted-foreground hover:text-foreground">
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Pending file preview */}
      {pendingFile && !editingId && (
        <div className="flex items-center gap-2 px-3 py-1.5 bg-muted/50 border-t border-border shrink-0">
          {pendingFile.previewUrl ? (
            <img src={pendingFile.previewUrl} alt="preview" className="h-8 w-8 rounded object-cover shrink-0" />
          ) : (
            <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-[10px] text-foreground truncate">{pendingFile.file.name}</p>
            <p className="text-[9px] text-muted-foreground">{formatFileSize(pendingFile.file.size)}</p>
          </div>
          <button onClick={removePendingFile} className="text-muted-foreground hover:text-foreground shrink-0">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* ── Input bar ─────────────────────────────────────────────── */}
      <div className="relative flex items-end gap-1 px-2 py-2 border-t border-border shrink-0">
        {/* @mention autocomplete */}
        {!editingId && mentionQuery !== null && filteredMentions.length > 0 && (
          <div className="absolute bottom-full left-2 right-2 mb-1 z-50 max-h-44 overflow-y-auto rounded-lg border border-border bg-popover shadow-xl">
            {filteredMentions.map((c, i) => (
              <button
                key={c.id}
                type="button"
                onMouseDown={(e) => { e.preventDefault(); insertMention(c); }}
                onMouseEnter={() => setMentionIndex(i)}
                className={cn(
                  "w-full flex items-center gap-2 px-2.5 py-1.5 text-left transition-colors",
                  i === mentionIndex ? "bg-muted" : "hover:bg-muted/60"
                )}
              >
                <div className={cn(
                  "h-6 w-6 shrink-0 rounded-full overflow-hidden flex items-center justify-center text-[10px] font-semibold",
                  c.id === "everyone" ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary"
                )}>
                  {c.id === "everyone"
                    ? "@"
                    : c.avatarUrl
                      ? <img src={c.avatarUrl} alt="" className="h-full w-full object-cover" />
                      : c.label.charAt(0)}
                </div>
                <span className="text-xs text-foreground truncate">
                  {c.id === "everyone" ? "Бүх гишүүн (@бүгд)" : c.label}
                </span>
              </button>
            ))}
          </div>
        )}

        {/* File attach */}
        <input
          ref={fileInputRef}
          type="file"
          className="hidden"
          accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.docx,.xlsx"
          onChange={handleFileSelect}
        />
        {!editingId && (
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-40 shrink-0"
            title="Файл хавсаргах"
          >
            <Paperclip className="h-4 w-4" />
          </button>
        )}

        <div className="relative shrink-0">
          <button
            onClick={() => setEmojiOpen((o) => !o)}
            className="h-7 w-7 flex items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title="Эможи"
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

        <textarea
          ref={inputRef}
          value={editingId ? editContent : content}
          onChange={(e) => {
            if (editingId) { setEditContent(e.target.value); return; }
            const value = e.target.value;
            const caret = e.target.selectionStart ?? value.length;
            setContent(value);
            const token = getMentionToken(value, caret);
            if (token) { setMentionQuery(token.query); setMentionIndex(0); }
            else setMentionQuery(null);
          }}
          onKeyDown={handleKeyDown}
          onPaste={handlePasteImage}
          placeholder={uploading ? "Файл хуулж байна..." : editingId ? "Засах..." : "Мессеж бичих..."}
          rows={1}
          disabled={uploading}
          className="flex-1 resize-none rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/30 max-h-16 overflow-y-auto disabled:opacity-60"
          style={{ minHeight: "30px" }}
        />

        <button
          onClick={() => (editingId ? void saveEdit() : void handleSend())}
          disabled={editingId ? !editContent.trim() : (!content.trim() && !pendingFile) || isSending || uploading}
          className="h-7 w-7 flex items-center justify-center rounded bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
          title={editingId ? "Хадгалах" : "Илгээх"}
        >
          {uploading ? (
            <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
          ) : editingId ? <Check className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
        </button>
      </div>

      {/* Image lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-overlay p-4"
          onClick={() => setLightboxUrl(null)}
        >
          <img
            src={lightboxUrl}
            alt=""
            className="max-h-full max-w-full rounded-lg object-contain"
            onClick={(e) => e.stopPropagation()}
          />
          <button
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 rounded-lg p-1.5 text-white/80 hover:bg-white/10 hover:text-white transition-colors"
            title="Хаах"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
      )}
    </div>
  );
}
