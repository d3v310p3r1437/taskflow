"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Send, MessageSquare } from "lucide-react";
import { cn } from "@/lib/utils";
import { sendMessage } from "@/server/actions/chat";
import type { MessageItem } from "@/server/actions/chat";
import { toast } from "sonner";

interface Props {
  conversationId: string | null;
  messages: MessageItem[];
  loading: boolean;
  currentUserId: string;
  onMessageSent: (msg: MessageItem) => void;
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

export function MessageArea({
  conversationId, messages, loading, currentUserId, onMessageSent,
}: Props) {
  const [content,    setContent]    = useState("");
  const [isPending,  startTransition] = useTransition();
  const bottomRef  = useRef<HTMLDivElement>(null);
  const inputRef   = useRef<HTMLTextAreaElement>(null);
  const prevConvId = useRef<string | null>(null);

  // Auto-scroll to bottom on new messages
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Clear input when switching conversations
  useEffect(() => {
    if (conversationId !== prevConvId.current) {
      setContent("");
      prevConvId.current = conversationId;
    }
  }, [conversationId]);

  function handleSend() {
    if (!conversationId || !content.trim() || isPending) return;
    const text = content.trim();
    setContent("");

    startTransition(async () => {
      const result = await sendMessage(conversationId, text);
      if (!result.ok) {
        toast.error(result.error);
        setContent(text);
        return;
      }
      onMessageSent(result.data);
    });

    inputRef.current?.focus();
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  }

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
      {/* Messages scroll area */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
        {loading ? (
          <div className="flex h-full items-center justify-center">
            <div className="h-5 w-5 animate-spin rounded-full border-2 border-primary border-t-transparent" />
          </div>
        ) : messages.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <MessageSquare className="h-8 w-8 text-muted-foreground/25" />
            <p className="text-sm text-muted-foreground">Мессеж байхгүй байна.</p>
            <p className="text-xs text-muted-foreground/60">Эхлэгч болоорой!</p>
          </div>
        ) : (
          <>
            {messages.map((msg, idx) => {
              const isMine     = msg.senderId === currentUserId;
              const prevMsg    = messages[idx - 1];
              const sameAuthor = prevMsg?.senderId === msg.senderId;

              return (
                <div
                  key={msg.id}
                  className={cn(
                    "flex gap-2",
                    isMine ? "flex-row-reverse" : "flex-row",
                    sameAuthor ? "mt-1" : "mt-3"
                  )}
                >
                  {/* Avatar — only show when author changes */}
                  {!isMine ? (
                    <div className={cn(
                      "h-7 w-7 shrink-0 rounded-full flex items-center justify-center text-[11px] font-semibold",
                      sameAuthor
                        ? "invisible"
                        : "bg-primary/15 text-primary mt-1"
                    )}>
                      {msg.senderLastName.charAt(0)}
                    </div>
                  ) : (
                    <div className="w-7 shrink-0" />
                  )}

                  <div className={cn(
                    "max-w-[70%] space-y-0.5",
                    isMine ? "items-end flex flex-col" : "items-start flex flex-col"
                  )}>
                    {!isMine && !sameAuthor && (
                      <p className="text-[11px] text-muted-foreground px-1">
                        {msg.senderLastName} {msg.senderFirstName}
                      </p>
                    )}
                    <div
                      className={cn(
                        "rounded-2xl px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap",
                        isMine
                          ? "bg-primary text-primary-foreground rounded-tr-sm"
                          : "bg-muted text-foreground rounded-tl-sm"
                      )}
                    >
                      {msg.content}
                    </div>
                    <p className={cn(
                      "text-[10px] text-muted-foreground/70 px-1",
                      isMine ? "text-right" : "text-left"
                    )}>
                      {formatMsgTime(msg.createdAt)}
                    </p>
                  </div>
                </div>
              );
            })}
          </>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input bar */}
      <div className="border-t border-border bg-card px-4 py-3">
        <div className="flex items-end gap-2">
          <textarea
            ref={inputRef}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Мессеж бичих... (Enter илгээх, Shift+Enter шинэ мөр)"
            rows={1}
            className="flex-1 resize-none rounded-xl border border-input bg-background px-3.5 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 max-h-32 overflow-y-auto"
            style={{ minHeight: "40px" }}
          />
          <button
            onClick={handleSend}
            disabled={!content.trim() || isPending}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Send className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
}
