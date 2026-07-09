"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Send, MessageSquare, Paperclip, X, FileText, Download, Info } from "lucide-react";
import { cn } from "@/lib/utils";
import { sendMessage, toggleReaction } from "@/server/actions/chat";
import { uploadChatFile, deleteChatFile } from "@/server/actions/chat-upload";
import type { MessageItem, ConversationListItem, OrgUserForChat } from "@/server/actions/chat";
import { toast } from "sonner";
import { ReactionBar } from "./ReactionBar";
import { GroupInfoModal } from "./GroupInfoModal";

interface PendingFile {
  file: File;
  previewUrl: string | null;
}

interface Props {
  conversationId: string | null;
  conversation: ConversationListItem | null;
  messages: MessageItem[];
  loading: boolean;
  currentUserId: string;
  orgUsers: OrgUserForChat[];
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
  if (bytes < 1024)       return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

export function MessageArea({
  conversationId, conversation, messages, loading, currentUserId,
  orgUsers, onMessageSent, onConversationLeft, onConversationDeleted, onGroupNameUpdated,
}: Props) {
  const [content,      setContent]      = useState("");
  const [pendingFile,  setPendingFile]  = useState<PendingFile | null>(null);
  const [uploading,    setUploading]    = useState(false);
  const [groupInfoOpen, setGroupInfoOpen] = useState(false);
  const [localMsgs,    setLocalMsgs]    = useState<MessageItem[]>(messages);
  const [isPending,    startTransition] = useTransition();
  const bottomRef   = useRef<HTMLDivElement>(null);
  const inputRef    = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const prevConvId  = useRef<string | null>(null);

  // Sync local messages with prop
  useEffect(() => { setLocalMsgs(messages); }, [messages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [localMsgs]);

  useEffect(() => {
    if (conversationId !== prevConvId.current) {
      setContent("");
      setPendingFile(null);
      prevConvId.current = conversationId;
    }
  }, [conversationId]);

  function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!fileInputRef.current) return;
    fileInputRef.current.value = "";
    if (!file) return;

    const MAX = 10 * 1024 * 1024;
    if (file.size > MAX) { toast.error("Файлын хэмжээ 10MB-аас хэтрэхгүй байх ёстой."); return; }

    const previewUrl = file.type.startsWith("image/")
      ? URL.createObjectURL(file)
      : null;
    setPendingFile({ file, previewUrl });
  }

  function removePendingFile() {
    if (pendingFile?.previewUrl) URL.revokeObjectURL(pendingFile.previewUrl);
    setPendingFile(null);
  }

  async function handleSend() {
    if (!conversationId || isPending || uploading) return;
    if (!content.trim() && !pendingFile) return;

    const text = content.trim();
    setContent("");
    const fileToSend = pendingFile;
    setPendingFile(null);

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
      const result = await sendMessage(conversationId, text, attachments);
      if (!result.ok) {
        toast.error(result.error);
        setContent(text);
        // Clean up orphaned server file if upload succeeded but message insert failed
        if (attachments?.[0]) void deleteChatFile(attachments[0].fileUrl);
        return;
      }
      onMessageSent(result.data);
    });

    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); handleSend(); }
  }

  function handleReactionToggle(messageId: string, emoji: string) {
    startTransition(async () => {
      const result = await toggleReaction(messageId, emoji);
      if (!result.ok) { toast.error(result.error); return; }
      // Update local reaction state
      setLocalMsgs((prev) =>
        prev.map((m) => m.id === messageId ? { ...m, reactions: result.data.reactions } : m)
      );
    });
  }

  const isGroup = conversation?.type === "group";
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
          <div className="h-8 w-8 shrink-0 rounded-full bg-primary/15 flex items-center justify-center text-sm font-semibold text-primary">
            {headerTitle.charAt(0).toUpperCase()}
          </div>
          <span className="text-sm font-semibold text-foreground truncate">{headerTitle}</span>
        </div>
        {isGroup && (
          <button
            onClick={() => setGroupInfoOpen(true)}
            className="flex h-7 w-7 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0"
            title="Групп мэдээлэл"
          >
            <Info className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Messages scroll area */}
      <div className="flex-1 overflow-y-auto px-4 py-4">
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
          <div className="space-y-1">
            {localMsgs.map((msg, idx) => {
              const isMine     = msg.senderId === currentUserId;
              const prevMsg    = localMsgs[idx - 1];
              const sameAuthor = prevMsg?.senderId === msg.senderId;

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
                      "h-7 w-7 shrink-0 rounded-full flex items-center justify-center text-[11px] font-semibold",
                      sameAuthor ? "invisible" : "bg-primary/15 text-primary mt-1"
                    )}>
                      {msg.senderLastName.charAt(0)}
                    </div>
                  ) : (
                    <div className="w-7 shrink-0" />
                  )}

                  <div className={cn(
                    "max-w-[70%]",
                    isMine ? "items-end flex flex-col" : "items-start flex flex-col"
                  )}>
                    {!isMine && !sameAuthor && (
                      <p className="text-[11px] text-muted-foreground px-1 mb-0.5">
                        {msg.senderLastName} {msg.senderFirstName}
                      </p>
                    )}

                    {/* Message bubble */}
                    <div
                      className={cn(
                        "rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap",
                        isMine
                          ? "bg-primary text-primary-foreground rounded-tr-sm"
                          : "bg-muted text-foreground rounded-tl-sm"
                      )}
                    >
                      {msg.content && <p>{msg.content}</p>}

                      {/* Attachments */}
                      {msg.attachments.map((a) => (
                        <div key={a.id} className="mt-1.5">
                          {a.fileType.startsWith("image/") ? (
                            <a href={a.fileUrl} target="_blank" rel="noopener noreferrer">
                              <img
                                src={a.fileUrl}
                                alt={a.fileName}
                                className="max-w-[200px] max-h-[200px] rounded-lg object-cover cursor-pointer hover:opacity-90 transition-opacity"
                              />
                            </a>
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

                    {/* Timestamp */}
                    <p className={cn(
                      "text-[10px] text-muted-foreground/70 px-1 mt-0.5",
                      isMine ? "text-right" : "text-left"
                    )}>
                      {formatMsgTime(msg.createdAt)}
                    </p>

                    {/* Reactions */}
                    <ReactionBar
                      messageId={msg.id}
                      reactions={msg.reactions}
                      currentUserId={currentUserId}
                      isMine={isMine}
                      onToggle={handleReactionToggle}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Pending file preview */}
      {pendingFile && (
        <div className="mx-4 mb-2 flex items-center gap-2 rounded-lg border border-border bg-muted/40 px-3 py-2">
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
      <div className="border-t border-border bg-card px-4 py-3">
        <div className="flex items-end gap-2">
          {/* File attach button */}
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

          <textarea
            ref={inputRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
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
    </div>
  );
}
