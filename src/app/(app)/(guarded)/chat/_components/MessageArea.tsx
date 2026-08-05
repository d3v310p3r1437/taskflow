"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  Send, MessageSquare, Paperclip, X, FileText, Download, Info,
  Pencil, Trash2, Reply, Search, Check, Smile,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { isEmojiOnly, countEmoji } from "@/lib/utils/emoji";
import {
  sendMessage, toggleReaction, editMessage, deleteMessage,
  sendTyping, searchMessages,
} from "@/server/actions/chat";
import { getGroupMembers } from "@/server/actions/chat-group";
import { uploadChatFile, deleteChatFile } from "@/server/actions/chat-upload";
import type { MessageItem, ConversationListItem, OrgUserForChat, ReplyPreview } from "@/server/actions/chat";
import type { MessageMention } from "@/db/schema/chat";
import { toast } from "sonner";
import { ReactionBar } from "./ReactionBar";
import { GroupInfoModal } from "./GroupInfoModal";
import type { TypingUser } from "./ChatClient";
import { EMOJI_CATEGORIES } from "./emoji-categories";
import { useChatContext } from "@/components/chat/ChatProvider";

interface PendingFile {
  file: File;
  previewUrl: string | null;
}

interface Props {
  conversationId: string | null;
  conversation: ConversationListItem | null;
  messages: MessageItem[];
  loading: boolean;
  hasMore: boolean;
  loadingMore: boolean;
  onLoadMore: () => void;
  currentUserId: string;
  orgUsers: OrgUserForChat[];
  typingUsers: TypingUser[];
  otherMemberReads: Record<string, string | null>;
  onMessageSent: (msg: MessageItem) => void;
  onConversationLeft: () => void;
  onConversationDeleted: () => void;
  onGroupNameUpdated: (conversationId: string, name: string) => void;
}

function formatMsgTime(iso: string): string {
  const dt  = new Date(iso);
  const now = new Date();
  const sameDay = dt.toDateString() === now.toDateString();
  const h  = String(dt.getHours()).padStart(2, "0");
  const m  = String(dt.getMinutes()).padStart(2, "0");
  if (sameDay) return `${h}:${m}`;
  const mo = String(dt.getMonth() + 1).padStart(2, "0");
  const d  = String(dt.getDate()).padStart(2, "0");
  return `${mo}-${d} ${h}:${m}`;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024)        return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function highlightText(text: string, query: string): React.ReactNode {
  if (!query) return text;
  const idx = text.toLowerCase().indexOf(query.toLowerCase());
  if (idx === -1) return text;
  return (
    <>
      {text.slice(0, idx)}
      <mark className="bg-yellow-200 dark:bg-yellow-700 rounded px-0.5">{text.slice(idx, idx + query.length)}</mark>
      {text.slice(idx + query.length)}
    </>
  );
}

// ── @mention helpers ──────────────────────────────────────────────────

type MentionCandidate = { id: string; label: string; avatarUrl: string | null };

// Detect the active "@token" immediately before the caret (no spaces inside).
function getMentionToken(value: string, caret: number): { start: number; query: string } | null {
  let i = caret - 1;
  while (i >= 0) {
    const ch = value[i];
    if (ch === "@") {
      const before = i === 0 ? "" : value[i - 1];
      if (i === 0 || /\s/.test(before)) {
        const query = value.slice(i + 1, caret);
        if (/\s/.test(query)) return null;
        return { start: i, query };
      }
      return null;
    }
    if (/\s/.test(ch)) return null;
    i--;
  }
  return null;
}

// Render message content with mentioned "@Label" spans highlighted.
function renderMentionContent(content: string, mentions: MessageMention[]): React.ReactNode {
  if (!mentions || mentions.length === 0) return content;
  const tokens = Array.from(new Set(mentions.map((m) => `@${m.label}`)))
    .sort((a, b) => b.length - a.length);
  const escaped = tokens.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  const re = new RegExp(`(${escaped.join("|")})`, "g");
  return content.split(re).map((part, i) =>
    tokens.includes(part)
      ? <span key={i} className="rounded bg-primary/15 px-0.5 font-medium text-primary">{part}</span>
      : <span key={i}>{part}</span>
  );
}

// ── Emoji insert picker ───────────────────────────────────────────────

interface EmojiInsertPickerProps {
  open: boolean;
  onSelect: (emoji: string) => void;
  onClose: () => void;
}

function EmojiInsertPicker({ open, onSelect, onClose }: EmojiInsertPickerProps) {
  const [activeTab,   setActiveTab]   = useState("frequent");
  const [searchQuery, setSearchQuery] = useState("");
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    setSearchQuery("");
    setActiveTab("frequent");
    function handleClick(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) onClose();
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open, onClose]);

  if (!open) return null;

  const filteredEmojis = searchQuery.trim()
    ? EMOJI_CATEGORIES.flatMap((c) => [...c.emojis]).filter((e) => e.includes(searchQuery))
    : [...EMOJI_CATEGORIES.find((c) => c.id === activeTab)!.emojis];

  return (
    <div
      ref={ref}
      className="absolute bottom-full mb-2 left-0 z-50 w-72 rounded-xl border border-border bg-popover shadow-xl"
    >
      {/* Search */}
      <div className="px-2 pt-2 pb-1">
        <input
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Хайх..."
          className="w-full rounded-lg border border-input bg-background px-2.5 py-1.5 text-xs placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40"
          onClick={(e) => e.stopPropagation()}
          autoFocus
        />
      </div>

      {/* Category tabs */}
      {!searchQuery && (
        <div className="flex border-b border-border px-1 gap-0.5">
          {EMOJI_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              onClick={() => setActiveTab(cat.id)}
              title={cat.title}
              className={cn(
                "flex-1 flex items-center justify-center py-1.5 text-base rounded-t-md transition-colors",
                activeTab === cat.id ? "bg-muted" : "hover:bg-muted/50"
              )}
            >
              {cat.label}
            </button>
          ))}
        </div>
      )}

      {/* Emoji grid */}
      <div className="h-44 overflow-y-auto p-1.5">
        {filteredEmojis.length === 0 ? (
          <p className="text-center text-xs text-muted-foreground py-6">Олдсонгүй</p>
        ) : (
          <div className="grid grid-cols-8 gap-0.5">
            {filteredEmojis.map((em, i) => (
              <button
                key={`${em}-${i}`}
                onClick={() => { onSelect(em); onClose(); }}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-lg hover:bg-muted transition-colors"
              >
                {em}
              </button>
            ))}
          </div>
        )}
      </div>

      {!searchQuery && (
        <div className="border-t border-border px-3 py-1">
          <p className="text-[10px] text-muted-foreground">
            {EMOJI_CATEGORIES.find((c) => c.id === activeTab)?.title}
          </p>
        </div>
      )}
    </div>
  );
}

// ── Main component ────────────────────────────────────────────────────

export function MessageArea({
  conversationId, conversation, messages, loading, hasMore, loadingMore, onLoadMore,
  currentUserId, orgUsers, typingUsers, otherMemberReads, onMessageSent, onConversationLeft,
  onConversationDeleted, onGroupNameUpdated,
}: Props) {
  const [content,           setContent]         = useState("");
  const [pendingFile,       setPendingFile]      = useState<PendingFile | null>(null);
  const [uploading,         setUploading]        = useState(false);
  const [groupInfoOpen,     setGroupInfoOpen]    = useState(false);
  const [localMsgs,         setLocalMsgs]        = useState<MessageItem[]>(messages);
  const [isPending,         startTransition]     = useTransition();

  // Edit state
  const [editingId,   setEditingId]   = useState<string | null>(null);
  const [editContent, setEditContent] = useState("");
  const [, startEditTx] = useTransition();

  // Reply state
  const [replyingTo, setReplyingTo] = useState<ReplyPreview | null>(null);

  // Search state
  const [searchOpen,    setSearchOpen]    = useState(false);
  const [searchQuery,   setSearchQuery]   = useState("");
  const [searchResults, setSearchResults] = useState<MessageItem[]>([]);
  const [searching,     setSearching]     = useState(false);

  // Emoji insert picker
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);

  // @mention autocomplete
  const [mentionQuery,    setMentionQuery]    = useState<string | null>(null);
  const [mentionIndex,    setMentionIndex]    = useState(0);
  const [pendingMentions, setPendingMentions] = useState<MessageMention[]>([]);
  const [groupMembers,    setGroupMembers]    = useState<MentionCandidate[]>([]);

  // Image lightbox
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  const scrollAreaRef    = useRef<HTMLDivElement>(null);
  const bottomRef        = useRef<HTMLDivElement>(null);
  const inputRef         = useRef<HTMLTextAreaElement>(null);
  const editInputRef     = useRef<HTMLTextAreaElement>(null);
  const fileInputRef     = useRef<HTMLInputElement>(null);
  const searchInputRef   = useRef<HTMLInputElement>(null);
  const emojiBtnRef      = useRef<HTMLDivElement>(null);
  const prevConvId       = useRef<string | null>(null);
  const lastTypingRef    = useRef<number>(0);
  const searchTimer      = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Scroll anchor: set before loadMore prepend, cleared after DOM update
  const anchorScrollHeight = useRef<number | null>(null);
  const shouldScrollBottom = useRef(true);

  // Sync messages from parent; schedule scroll-to-bottom only when NOT a loadMore prepend
  useEffect(() => {
    if (anchorScrollHeight.current === null) shouldScrollBottom.current = true;
    setLocalMsgs(messages);
  }, [messages]);

  // After localMsgs updates: restore anchor OR scroll to bottom
  useEffect(() => {
    const area = scrollAreaRef.current;
    if (!area) return;
    if (anchorScrollHeight.current !== null) {
      area.scrollTop += area.scrollHeight - anchorScrollHeight.current;
      anchorScrollHeight.current = null;
      return;
    }
    if (shouldScrollBottom.current) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth" });
      shouldScrollBottom.current = false;
    }
  }, [localMsgs]);

  useEffect(() => {
    if (conversationId !== prevConvId.current) {
      anchorScrollHeight.current = null;
      shouldScrollBottom.current = true;
      setContent("");
      setPendingFile(null);
      setEditingId(null);
      setReplyingTo(null);
      setSearchOpen(false);
      setSearchQuery("");
      setSearchResults([]);
      setEmojiPickerOpen(false);
      setMentionQuery(null);
      setPendingMentions([]);
      prevConvId.current = conversationId;
    }
  }, [conversationId]);

  useEffect(() => {
    if (editingId && editInputRef.current) {
      editInputRef.current.focus();
      editInputRef.current.setSelectionRange(editContent.length, editContent.length);
    }
  }, [editingId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (searchOpen) searchInputRef.current?.focus();
  }, [searchOpen]);

  // Load group members for @mention autocomplete (direct chats use the other user)
  useEffect(() => {
    if (conversation?.type === "group" && conversationId) {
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
  }, [conversationId, conversation?.type, currentUserId]);

  // Close lightbox on Escape
  useEffect(() => {
    if (!lightboxUrl) return;
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") setLightboxUrl(null); }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [lightboxUrl]);

  // ── File ──────────────────────────────────────────────────────────

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!fileInputRef.current) return;
    fileInputRef.current.value = "";
    if (!file) return;
    const MAX = 10 * 1024 * 1024;
    if (file.size > MAX) { toast.error("Файлын хэмжээ 10MB-аас хэтрэхгүй байх ёстой."); return; }
    const previewUrl = file.type.startsWith("image/") ? URL.createObjectURL(file) : null;
    setPendingFile({ file, previewUrl });
  }

  function removePendingFile() {
    if (pendingFile?.previewUrl) URL.revokeObjectURL(pendingFile.previewUrl);
    setPendingFile(null);
  }

  // ── Emoji insert ──────────────────────────────────────────────────

  function insertEmoji(emoji: string) {
    const textarea = inputRef.current;
    if (!textarea) { setContent((p) => p + emoji); return; }
    const start = textarea.selectionStart ?? content.length;
    const end   = textarea.selectionEnd   ?? content.length;
    const next  = content.slice(0, start) + emoji + content.slice(end);
    setContent(next);
    requestAnimationFrame(() => {
      textarea.focus();
      const pos = start + emoji.length;
      textarea.setSelectionRange(pos, pos);
    });
  }

  // ── @mention autocomplete ─────────────────────────────────────────

  const mentionCandidates: MentionCandidate[] = useMemo(() => {
    if (conversation?.type === "group") {
      return [{ id: "everyone", label: "бүгд", avatarUrl: null }, ...groupMembers];
    }
    if (conversation?.otherUser) {
      const o = conversation.otherUser;
      return [{ id: o.id, label: `${o.lastName} ${o.firstName}`, avatarUrl: o.avatarUrl }];
    }
    return [];
  }, [conversation, groupMembers]);

  const filteredMentions = useMemo(() => {
    if (mentionQuery === null) return [];
    const q = mentionQuery.toLowerCase();
    return mentionCandidates.filter((c) => {
      if (c.id === "everyone") return q === "" || "бүгд".includes(q) || "everyone".includes(q);
      return c.label.toLowerCase().includes(q);
    }).slice(0, 8);
  }, [mentionQuery, mentionCandidates]);

  function insertMention(cand: MentionCandidate) {
    const textarea = inputRef.current;
    const caret = textarea?.selectionStart ?? content.length;
    const token = getMentionToken(content, caret);
    if (!token) { setMentionQuery(null); return; }
    const before = content.slice(0, token.start);
    const after  = content.slice(caret);
    const insert = `@${cand.label} `;
    setContent(before + insert + after);
    setPendingMentions((prev) =>
      prev.some((m) => m.id === cand.id) ? prev : [...prev, { id: cand.id, label: cand.label }]
    );
    setMentionQuery(null);
    const pos = (before + insert).length;
    requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(pos, pos);
    });
  }

  // ── Infinity scroll (дээш татах) ─────────────────────────────────

  function handleScrollArea(e: React.UIEvent<HTMLDivElement>) {
    const el = e.currentTarget;
    if (el.scrollTop < 80 && hasMore && !loadingMore && anchorScrollHeight.current === null) {
      anchorScrollHeight.current = el.scrollHeight;
      onLoadMore();
    }
  }

  // ── Typing throttle ───────────────────────────────────────────────

  function handleContentChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const value = e.target.value;
    const caret = e.target.selectionStart ?? value.length;
    setContent(value);

    // @mention token detection
    const token = getMentionToken(value, caret);
    if (token) { setMentionQuery(token.query); setMentionIndex(0); }
    else setMentionQuery(null);

    if (!conversationId) return;
    const now = Date.now();
    if (now - lastTypingRef.current > 3000) {
      lastTypingRef.current = now;
      void sendTyping(conversationId);
    }
  }

  // ── Send ──────────────────────────────────────────────────────────

  async function handleSend() {
    if (!conversationId || isPending || uploading) return;
    if (!content.trim() && !pendingFile) return;

    const text    = content.trim();
    const replyId = replyingTo?.id;
    // Keep only mentions whose "@Label" token is still present in the text
    const mentionsToSend = pendingMentions.filter((m) => content.includes(`@${m.label}`));
    setContent("");
    setPendingMentions([]);
    setMentionQuery(null);
    const fileToSend = pendingFile;
    setPendingFile(null);
    setReplyingTo(null);
    setEmojiPickerOpen(false);

    let attachments: Array<{ fileUrl: string; fileName: string; fileType: string; fileSize: number }> | undefined;

    if (fileToSend) {
      setUploading(true);
      const fd = new FormData();
      fd.append("file", fileToSend.file);
      const uploadResult = await uploadChatFile(fd);
      setUploading(false);

      if (!uploadResult.ok) {
        toast.error(uploadResult.error);
        setContent(text);
        setPendingFile(fileToSend);
        return;
      }
      attachments = [uploadResult.data];
      if (fileToSend.previewUrl) URL.revokeObjectURL(fileToSend.previewUrl);
    }

    startTransition(async () => {
      const result = await sendMessage(conversationId, text, attachments, replyId, mentionsToSend);
      if (!result.ok) {
        toast.error(result.error);
        setContent(text);
        setPendingMentions(mentionsToSend);
        if (attachments?.[0]) void deleteChatFile(attachments[0].fileUrl);
        return;
      }
      onMessageSent(result.data);
    });

    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (mentionQuery !== null && filteredMentions.length > 0) {
      if (e.key === "ArrowDown") { e.preventDefault(); setMentionIndex((i) => Math.min(i + 1, filteredMentions.length - 1)); return; }
      if (e.key === "ArrowUp")   { e.preventDefault(); setMentionIndex((i) => Math.max(i - 1, 0)); return; }
      if (e.key === "Enter" || e.key === "Tab") { e.preventDefault(); insertMention(filteredMentions[mentionIndex]); return; }
      if (e.key === "Escape")    { e.preventDefault(); setMentionQuery(null); return; }
    }
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  // ── Edit ──────────────────────────────────────────────────────────

  function startEdit(msg: MessageItem) {
    setEditingId(msg.id);
    setEditContent(msg.content);
  }

  function cancelEdit() {
    setEditingId(null);
    setEditContent("");
  }

  function handleEditKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); saveEdit(); }
    if (e.key === "Escape") cancelEdit();
  }

  function saveEdit() {
    if (!editingId) return;
    const trimmed     = editContent.trim();
    const origContent = localMsgs.find((m) => m.id === editingId)?.content;
    if (!trimmed) return;
    if (trimmed === origContent) { cancelEdit(); return; }

    const msgId = editingId;
    setEditingId(null);

    const now = new Date().toISOString();
    setLocalMsgs((prev) => prev.map((m) => m.id === msgId ? { ...m, content: trimmed, editedAt: now } : m));

    startEditTx(async () => {
      const result = await editMessage(msgId, trimmed);
      if (!result.ok) {
        toast.error(result.error);
        setLocalMsgs((prev) => prev.map((m) => m.id === msgId ? { ...m, content: origContent ?? m.content, editedAt: m.editedAt } : m));
      }
    });
  }

  // ── Delete ────────────────────────────────────────────────────────

  function handleDelete(msgId: string) {
    if (!window.confirm("Энэ мессежийг устгах уу?")) return;

    const snapshot = localMsgs.find((m) => m.id === msgId);
    if (!snapshot) return;

    // Optimistic: mark as deleted
    setLocalMsgs((prev) =>
      prev.map((m) => m.id === msgId
        ? { ...m, deletedAt: new Date().toISOString(), content: "", editedAt: null, attachments: [], reactions: [] }
        : m
      )
    );

    startTransition(async () => {
      const result = await deleteMessage(msgId);
      if (!result.ok) {
        toast.error(result.error);
        setLocalMsgs((prev) => prev.map((m) => m.id === msgId ? snapshot : m));
      }
    });
  }

  // ── Reply ─────────────────────────────────────────────────────────

  function handleReply(msg: MessageItem) {
    setReplyingTo({
      id:              msg.id,
      content:         msg.content,
      senderFirstName: msg.senderFirstName,
      senderLastName:  msg.senderLastName,
    });
    inputRef.current?.focus();
  }

  // ── Reaction ──────────────────────────────────────────────────────

  function handleReactionToggle(messageId: string, emoji: string) {
    startTransition(async () => {
      const result = await toggleReaction(messageId, emoji);
      if (!result.ok) { toast.error(result.error); return; }
      setLocalMsgs((prev) => prev.map((m) => m.id === messageId ? { ...m, reactions: result.data.reactions } : m));
    });
  }

  // ── Search ────────────────────────────────────────────────────────

  function handleSearchChange(q: string) {
    setSearchQuery(q);
    if (searchTimer.current) clearTimeout(searchTimer.current);
    if (!q.trim() || q.trim().length < 2) { setSearchResults([]); return; }
    searchTimer.current = setTimeout(async () => {
      if (!conversationId) return;
      setSearching(true);
      const result = await searchMessages(conversationId, q);
      setSearching(false);
      if (result.ok) setSearchResults(result.data);
    }, 400);
  }

  function closeSearch() {
    setSearchOpen(false);
    setSearchQuery("");
    setSearchResults([]);
  }

  // ── Derived ───────────────────────────────────────────────────────

  const { onlineUsers } = useChatContext();
  const isGroup         = conversation?.type === "group";
  const isOtherOnline   = !isGroup && !!conversation?.otherUser?.id && onlineUsers.has(conversation.otherUser.id);

  const lastReadMsgId = useMemo(() => {
    if (!conversation || conversation.type !== "direct" || !conversation.otherUser) return null;
    const lastReadStr = otherMemberReads[conversation.otherUser.id];
    if (!lastReadStr) return null;
    const lastReadDate = new Date(lastReadStr);
    let result: string | null = null;
    for (const msg of localMsgs) {
      if (msg.senderId === currentUserId && !msg.deletedAt && new Date(msg.createdAt) <= lastReadDate) {
        result = msg.id;
      }
    }
    return result;
  }, [localMsgs, otherMemberReads, conversation, currentUserId]);

  const headerTitle = isGroup
    ? (conversation?.name ?? "Групп чат")
    : conversation
      ? `${conversation.otherUser?.lastName ?? ""} ${conversation.otherUser?.firstName ?? ""}`.trim()
      : "";

  if (!conversationId) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-muted/10 text-center">
        <MessageSquare className="h-10 w-10 text-muted-foreground/25" />
        <p className="text-sm text-muted-foreground">Чат сонгоно уу</p>
        <p className="text-xs text-muted-foreground/60">эсвэл шинэ чат эхлүүлнэ үү</p>
      </div>
    );
  }

  return (
    <div className="flex flex-1 flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-border bg-card px-4 py-2.5 shrink-0">
        <div className="flex items-center gap-2.5 min-w-0">
          {/* Avatar with online dot */}
          <div className="relative h-8 w-8 shrink-0">
            <div className={cn(
              "h-8 w-8 rounded-full overflow-hidden",
              (!isGroup && conversation?.otherUser?.avatarUrl)
                ? ""
                : "bg-primary/15 flex items-center justify-center text-sm font-semibold text-primary"
            )}>
              {!isGroup && conversation?.otherUser?.avatarUrl
                ? <img src={conversation.otherUser.avatarUrl} alt="" className="h-full w-full object-cover" />
                : (isGroup
                    ? headerTitle.charAt(0).toUpperCase()
                    : (conversation?.otherUser?.firstName ?? headerTitle).charAt(0).toUpperCase()
                  )
              }
            </div>
            {isOtherOnline && (
              <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-green-400 border-2 border-card" />
            )}
          </div>
          {/* Name + online status */}
          <div className="flex flex-col min-w-0">
            <span className="text-sm font-semibold text-foreground truncate leading-tight">{headerTitle}</span>
            {!isGroup && (
              <span className={cn(
                "text-[11px] leading-tight",
                isOtherOnline ? "text-green-500" : "text-muted-foreground/50"
              )}>
                {isOtherOnline ? "Онлайн" : "Офлайн"}
              </span>
            )}
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={() => setSearchOpen((p) => !p)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            title="Мессеж хайх"
          >
            <Search className="h-4 w-4" />
          </button>
          {isGroup && (
            <button
              onClick={() => setGroupInfoOpen(true)}
              className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              title="Групп мэдээлэл"
            >
              <Info className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Search panel */}
      {searchOpen && (
        <div className="border-b border-border bg-card/80 px-4 py-2 shrink-0">
          <div className="flex items-center gap-2">
            <Search className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <input
              ref={searchInputRef}
              value={searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder="Мессеж хайх..."
              className="flex-1 text-sm bg-transparent outline-none placeholder:text-muted-foreground"
            />
            {searching && (
              <div className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary border-t-transparent shrink-0" />
            )}
            <button onClick={closeSearch} className="text-muted-foreground hover:text-foreground shrink-0">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          {searchResults.length > 0 && (
            <div className="mt-2 max-h-48 overflow-y-auto space-y-0.5 rounded-lg border border-border bg-background">
              {searchResults.map((msg) => (
                <div key={msg.id} className="px-3 py-2 hover:bg-muted/50 cursor-pointer transition-colors">
                  <p className="text-[11px] font-semibold text-muted-foreground">
                    {msg.senderLastName} {msg.senderFirstName} · {formatMsgTime(msg.createdAt)}
                  </p>
                  <p className="text-xs text-foreground line-clamp-2 mt-0.5">
                    {highlightText(msg.content, searchQuery)}
                  </p>
                </div>
              ))}
            </div>
          )}
          {searchQuery.trim().length >= 2 && !searching && searchResults.length === 0 && (
            <p className="mt-2 text-xs text-muted-foreground">Үр дүн олдсонгүй.</p>
          )}
        </div>
      )}

      {/* Messages scroll area */}
      <div ref={scrollAreaRef} className="flex-1 overflow-y-auto px-4 py-4" onScroll={handleScrollArea}>
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : localMsgs.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <MessageSquare className="h-8 w-8 text-muted-foreground/25" />
            <p className="text-sm text-muted-foreground">Мессеж байхгүй байна.</p>
            <p className="text-xs text-muted-foreground/60">Эхлэгч болоорой!</p>
          </div>
        ) : (
          <>
            {/* Top: loading spinner or start-of-history marker */}
            {loadingMore ? (
              <div className="flex justify-center py-3">
                <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary border-t-transparent" />
              </div>
            ) : !hasMore ? (
              <div className="flex justify-center py-3">
                <span className="text-xs text-muted-foreground/50">— Эхлэл —</span>
              </div>
            ) : null}
          <div className="space-y-1">
            {localMsgs.map((msg, idx) => {
              // System event — centered, small, gray; no avatar / actions / reactions
              if (msg.type === "system") {
                return (
                  <div key={msg.id} className="flex justify-center my-2 px-4">
                    <span className="rounded-full bg-muted px-3 py-1 text-[11px] text-muted-foreground text-center max-w-[85%]">
                      {msg.content}
                    </span>
                  </div>
                );
              }
              const isMine     = msg.senderId === currentUserId;
              const prevMsg    = localMsgs[idx - 1];
              const sameAuthor = prevMsg?.senderId === msg.senderId;
              const isEditing  = editingId === msg.id;
              const isDeleted  = !!msg.deletedAt;
              const emojiOnly  = !isDeleted && !isEditing && !msg.replyToMessage && msg.attachments.length === 0 && isEmojiOnly(msg.content ?? "");
              const emojiCount = emojiOnly ? countEmoji(msg.content!) : 0;

              return (
                <div
                  key={msg.id}
                  className={cn(
                    "group/msg flex gap-2",
                    isMine ? "flex-row-reverse" : "flex-row",
                    sameAuthor ? "mt-0.5" : "mt-3"
                  )}
                >
                  {/* Avatar */}
                  {!isMine ? (
                    <div className={cn(
                      "h-7 w-7 shrink-0 rounded-full overflow-hidden",
                      sameAuthor ? "invisible" : "mt-1",
                      !msg.senderAvatarUrl && "flex items-center justify-center text-[11px] font-semibold bg-primary/15 text-primary"
                    )}>
                      {msg.senderAvatarUrl
                        ? <img src={msg.senderAvatarUrl} alt="" className="h-full w-full object-cover" />
                        : msg.senderFirstName.charAt(0)
                      }
                    </div>
                  ) : (
                    <div className="w-7 shrink-0" />
                  )}

                  <div className={cn(
                    "max-w-[72%] relative",
                    isMine ? "items-end flex flex-col" : "items-start flex flex-col"
                  )}>
                    {!isMine && !sameAuthor && (
                      <p className="text-[11px] text-muted-foreground px-1 mb-0.5">
                        {msg.senderLastName} {msg.senderFirstName}
                      </p>
                    )}

                    {/* Action buttons — hover (hidden for deleted/editing) */}
                    {!isEditing && !isDeleted && (
                      <div className={cn(
                        "absolute -top-6 flex items-center gap-0.5 opacity-0 group-hover/msg:opacity-100 transition-opacity",
                        isMine ? "right-0" : "left-0"
                      )}>
                        <button
                          onClick={() => handleReply(msg)}
                          className="flex h-6 w-6 items-center justify-center rounded-md bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted shadow-sm transition-colors"
                          title="Хариулах"
                        >
                          <Reply className="h-3 w-3" />
                        </button>
                        {isMine && (
                          <>
                            <button
                              onClick={() => startEdit(msg)}
                              className="flex h-6 w-6 items-center justify-center rounded-md bg-card border border-border text-muted-foreground hover:text-foreground hover:bg-muted shadow-sm transition-colors"
                              title="Засах"
                            >
                              <Pencil className="h-3 w-3" />
                            </button>
                            <button
                              onClick={() => handleDelete(msg.id)}
                              className="flex h-6 w-6 items-center justify-center rounded-md bg-card border border-border text-muted-foreground hover:text-destructive hover:bg-destructive/10 shadow-sm transition-colors"
                              title="Устгах"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          </>
                        )}
                      </div>
                    )}

                    {/* Deleted placeholder */}
                    {isDeleted ? (
                      <div className={cn(
                        "rounded-2xl px-3.5 py-2 text-sm italic border",
                        isMine
                          ? "bg-muted/30 text-muted-foreground border-border rounded-tr-sm"
                          : "bg-muted/20 text-muted-foreground border-border/50 rounded-tl-sm"
                      )}>
                        🗑 Энэ мессежийг устгасан
                      </div>
                    ) : isEditing ? (
                      /* Edit mode */
                      <div className="w-full flex flex-col gap-1">
                        <textarea
                          ref={editInputRef}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          onKeyDown={handleEditKeyDown}
                          rows={2}
                          className="w-full min-w-[200px] resize-none rounded-xl border border-primary bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 max-h-40 overflow-y-auto"
                        />
                        <div className={cn("flex gap-1", isMine ? "justify-end" : "justify-start")}>
                          <button
                            onClick={cancelEdit}
                            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] text-muted-foreground hover:bg-muted transition-colors border border-border"
                          >
                            <X className="h-3 w-3" /> Болих
                          </button>
                          <button
                            onClick={saveEdit}
                            disabled={!editContent.trim()}
                            className="flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] bg-primary text-primary-foreground hover:opacity-90 transition-opacity disabled:opacity-40"
                          >
                            <Check className="h-3 w-3" /> Хадгалах
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Normal message bubble */
                      <div className={cn(
                        "break-words whitespace-pre-wrap",
                        emojiOnly
                          ? cn("px-1 py-0.5 leading-none", emojiCount === 1 ? "text-5xl" : "text-4xl")
                          : cn(
                              "rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                              isMine
                                ? "bg-primary text-primary-foreground rounded-tr-sm"
                                : "bg-muted text-foreground rounded-tl-sm"
                            )
                      )}>
                        {/* Reply quote */}
                        {msg.replyToMessage && (
                          <div className={cn(
                            "border-l-2 pl-2 mb-1.5 pb-1 border-b opacity-75",
                            isMine
                              ? "border-primary-foreground/50 border-b-primary-foreground/20"
                              : "border-primary/50 border-b-border"
                          )}>
                            <p className="text-[10px] font-semibold truncate">
                              {msg.replyToMessage.senderLastName} {msg.replyToMessage.senderFirstName}
                            </p>
                            <p className="text-[11px] opacity-80 line-clamp-1 italic">
                              {msg.replyToMessage.content || "устгагдсан мессеж"}
                            </p>
                          </div>
                        )}

                        {msg.content && <p>{renderMentionContent(msg.content, msg.mentions)}</p>}

                        {/* Attachments */}
                        {msg.attachments.map((a) => (
                          <div key={a.id} className="mt-1.5">
                            {a.fileType.startsWith("image/") ? (
                              <button type="button" onClick={() => setLightboxUrl(a.fileUrl)} className="block">
                                <img
                                  src={a.fileUrl}
                                  alt={a.fileName}
                                  className="max-w-[200px] max-h-[200px] rounded-lg object-cover cursor-zoom-in hover:opacity-90 transition-opacity"
                                />
                              </button>
                            ) : (
                              <a
                                href={a.fileUrl}
                                download={a.fileName}
                                className={cn(
                                  "flex items-center gap-2 rounded-lg px-2.5 py-2 border transition-colors",
                                  isMine
                                    ? "border-primary-foreground/20 hover:bg-primary-foreground/10"
                                    : "border-border hover:bg-background/60"
                                )}
                              >
                                <FileText className="h-4 w-4 shrink-0" />
                                <div className="min-w-0 flex-1">
                                  <p className="text-xs font-medium truncate max-w-[160px]">{a.fileName}</p>
                                  <p className="text-[10px] opacity-70">{formatFileSize(a.fileSize)}</p>
                                </div>
                                <Download className="h-3.5 w-3.5 shrink-0 opacity-70" />
                              </a>
                            )}
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Timestamp + edited badge + read receipt (hidden for deleted/editing) */}
                    {!isEditing && !isDeleted && (
                      <div className={cn(
                        "flex items-center gap-1.5 px-1 mt-0.5",
                        isMine ? "flex-row-reverse" : "flex-row"
                      )}>
                        <p className="text-[10px] text-muted-foreground/70">
                          {formatMsgTime(msg.createdAt)}
                        </p>
                        {msg.editedAt && (
                          <span className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground/80 font-medium">
                            <Pencil className="h-2.5 w-2.5" />
                            засварласан
                          </span>
                        )}
                        {isMine && msg.id === lastReadMsgId && (
                          <span className="text-[10px] text-primary/70 flex items-center gap-0.5">
                            <Check className="h-2.5 w-2.5" />
                            <Check className="-ml-1.5 h-2.5 w-2.5" />
                          </span>
                        )}
                      </div>
                    )}

                    {/* Reactions (hidden for deleted) */}
                    {!isEditing && !isDeleted && (
                      <ReactionBar
                        messageId={msg.id}
                        reactions={msg.reactions}
                        currentUserId={currentUserId}
                        isMine={isMine}
                        onToggle={handleReactionToggle}
                      />
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Typing indicator */}
      {typingUsers.length > 0 && (
        <div className="px-4 py-1 shrink-0">
          <p className="text-xs text-muted-foreground italic">
            {typingUsers.map((u) => u.name).join(", ")} бичиж байна...
          </p>
        </div>
      )}

      {/* Reply preview */}
      {replyingTo && (
        <div className="mx-4 mb-2 flex items-start gap-2 rounded-lg border-l-2 border-primary bg-muted/40 px-3 py-1.5 shrink-0">
          <Reply className="h-3.5 w-3.5 text-primary mt-0.5 shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-[11px] font-semibold text-primary">
              {replyingTo.senderLastName} {replyingTo.senderFirstName}
            </p>
            <p className="text-xs text-muted-foreground truncate">
              {replyingTo.content || "(файл)"}
            </p>
          </div>
          <button onClick={() => setReplyingTo(null)} className="text-muted-foreground hover:text-foreground shrink-0 mt-0.5">
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Pending file preview */}
      {pendingFile && (
        <div className="mx-4 mb-2 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2 shrink-0">
          {pendingFile.previewUrl ? (
            <img src={pendingFile.previewUrl} alt="preview" className="h-10 w-10 rounded object-cover shrink-0" />
          ) : (
            <FileText className="h-5 w-5 text-muted-foreground shrink-0" />
          )}
          <div className="flex-1 min-w-0">
            <p className="text-xs text-foreground truncate">{pendingFile.file.name}</p>
            <p className="text-[10px] text-muted-foreground">{formatFileSize(pendingFile.file.size)}</p>
          </div>
          <button onClick={removePendingFile} className="text-muted-foreground hover:text-foreground shrink-0">
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Input bar */}
      <div className="relative border-t border-border bg-card px-4 py-3 shrink-0">
        {/* @mention autocomplete */}
        {mentionQuery !== null && filteredMentions.length > 0 && (
          <div className="absolute bottom-full left-4 right-4 mb-2 z-50 max-h-56 overflow-y-auto rounded-xl border border-border bg-popover shadow-xl">
            {filteredMentions.map((c, i) => (
              <button
                key={c.id}
                type="button"
                onMouseDown={(e) => { e.preventDefault(); insertMention(c); }}
                onMouseEnter={() => setMentionIndex(i)}
                className={cn(
                  "w-full flex items-center gap-2.5 px-3 py-2 text-left transition-colors",
                  i === mentionIndex ? "bg-muted" : "hover:bg-muted/60"
                )}
              >
                <div className={cn(
                  "h-7 w-7 shrink-0 rounded-full overflow-hidden flex items-center justify-center text-xs font-semibold",
                  c.id === "everyone" ? "bg-primary text-primary-foreground" : "bg-primary/15 text-primary"
                )}>
                  {c.id === "everyone"
                    ? "@"
                    : c.avatarUrl
                      ? <img src={c.avatarUrl} alt="" className="h-full w-full object-cover" />
                      : c.label.charAt(0)}
                </div>
                <span className="text-sm text-foreground truncate">
                  {c.id === "everyone" ? "Бүх гишүүн (@бүгд)" : c.label}
                </span>
              </button>
            ))}
          </div>
        )}
        <div className="flex items-end gap-2">
          {/* File attach */}
          <input
            ref={fileInputRef}
            type="file"
            className="hidden"
            accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.docx,.xlsx"
            onChange={handleFileSelect}
          />
          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={isPending || uploading}
            title="Файл хавсаргах"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border text-muted-foreground hover:bg-muted hover:text-foreground transition-colors disabled:opacity-40"
          >
            <Paperclip className="h-4 w-4" />
          </button>

          {/* Emoji insert button */}
          <div ref={emojiBtnRef} className="relative shrink-0">
            <button
              onClick={() => setEmojiPickerOpen((p) => !p)}
              disabled={isPending || uploading}
              title="Эможи оруулах"
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-xl border border-border transition-colors disabled:opacity-40",
                emojiPickerOpen
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              )}
            >
              <Smile className="h-4 w-4" />
            </button>
            <EmojiInsertPicker
              open={emojiPickerOpen}
              onSelect={insertEmoji}
              onClose={() => setEmojiPickerOpen(false)}
            />
          </div>

          <textarea
            ref={inputRef}
            value={content}
            onChange={handleContentChange}
            onKeyDown={handleKeyDown}
            placeholder={uploading ? "Файл хуулж байна..." : "Мессеж бичих... (Enter илгээх, Shift+Enter шинэ мөр)"}
            rows={1}
            disabled={uploading}
            className="flex-1 resize-none rounded-xl border border-input bg-background px-3.5 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 max-h-32 overflow-y-auto disabled:opacity-60"
            style={{ minHeight: "40px" }}
          />

          <button
            onClick={handleSend}
            disabled={(!content.trim() && !pendingFile) || isPending || uploading}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {uploading ? (
              <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
            ) : (
              <Send className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {/* Group info modal */}
      {isGroup && conversation && (
        <GroupInfoModal
          open={groupInfoOpen}
          onClose={() => setGroupInfoOpen(false)}
          conversationId={conversationId}
          groupName={conversation.name ?? ""}
          currentUserId={currentUserId}
          orgUsers={orgUsers}
          onLeft={onConversationLeft}
          onDeleted={onConversationDeleted}
          onNameUpdated={(name) => onGroupNameUpdated(conversationId, name)}
        />
      )}

      {/* Image lightbox */}
      {lightboxUrl && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4"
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
