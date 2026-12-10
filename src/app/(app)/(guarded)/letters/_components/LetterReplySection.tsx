"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { MessageSquare, Send } from "lucide-react";
import { formatDateTime } from "@/lib/utils/format";
import { sendLetterReply } from "@/server/actions/letters";

function nameInitial(name: string): string {
  const after = name.includes(".") ? name.slice(name.indexOf(".") + 1) : name;
  return after.replace(/[^а-яёөүА-ЯЁӨҮA-Za-z]/g, "").charAt(0).toUpperCase() || "?";
}
import { RichTextEditor } from "@/components/shared/RichTextEditor";
import { RichTextContent } from "@/components/shared/RichTextContent";
import { uploadLetterImage } from "@/server/actions/letter-image-upload";
import type { LetterReplyRow } from "@/server/actions/letters";

interface Props {
  letterId:   string;
  isSender:   boolean;
  senderName: string;
  replies:    LetterReplyRow[];
}

// ── Recipient view: own thread + reply form ───────────────────

function RecipientView({
  letterId,
  senderName,
  replies,
}: {
  letterId:   string;
  senderName: string;
  replies:    LetterReplyRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [body, setBody]   = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setError(null);
    startTransition(async () => {
      const result = await sendLetterReply(letterId, body);
      if (!result.ok) { setError(result.error); return; }
      setBody("");
      router.refresh();
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card">
      {replies.length > 0 && (
        <div className="divide-y divide-border">
          {replies.map((r) => {
            const isOriginalSender = r.senderId !== r.threadRecipientId;
            return (
              <div
                key={r.id}
                className={`px-6 py-4 ${isOriginalSender ? "bg-muted/20" : ""}`}
              >
                <div className="flex items-start gap-3">
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      isOriginalSender
                        ? "bg-primary/15 text-primary"
                        : "bg-muted text-muted-foreground"
                    }`}
                  >
                    {isOriginalSender ? nameInitial(senderName) : nameInitial(r.senderName)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex items-baseline gap-2">
                      <span className="text-sm font-medium text-foreground">
                        {isOriginalSender ? senderName : r.senderName}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {formatDateTime(r.createdAt)}
                      </span>
                    </div>
                    <RichTextContent html={r.body} />
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <div className={`px-6 py-4 ${replies.length > 0 ? "border-t border-border" : ""}`}>
        <form onSubmit={handleSubmit} className="space-y-3">
          <RichTextEditor
            value={body}
            onChange={setBody}
            disabled={pending}
            minHeight={120}
            placeholder="Хариу бичнэ үү..."
            uploadImageFn={uploadLetterImage}
          />
          {error && <p className="text-xs text-danger-emphasis">{error}</p>}
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={pending || !body.trim()}
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Send className="h-3.5 w-3.5" />
              {pending ? "Илгээж байна..." : "Хариу илгээх"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ── Sender view: all threads grouped by recipient ─────────────

function SenderView({
  letterId,
  replies,
}: {
  letterId: string;
  replies:  LetterReplyRow[];
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [inputs, setInputs] = useState<Record<string, string>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Group by threadRecipientId
  const threadMap = new Map<string, { recipientId: string; recipientName: string; messages: LetterReplyRow[] }>();
  for (const r of replies) {
    if (!threadMap.has(r.threadRecipientId)) {
      threadMap.set(r.threadRecipientId, {
        recipientId:   r.threadRecipientId,
        recipientName: r.threadRecipientName,
        messages:      [],
      });
    }
    threadMap.get(r.threadRecipientId)!.messages.push(r);
  }
  const threads = Array.from(threadMap.values());

  function handleReply(threadRecipientId: string) {
    const body = inputs[threadRecipientId]?.trim();
    if (!body) return;
    setErrors((e) => ({ ...e, [threadRecipientId]: "" }));
    startTransition(async () => {
      const result = await sendLetterReply(letterId, body, threadRecipientId);
      if (!result.ok) {
        setErrors((e) => ({ ...e, [threadRecipientId]: result.error }));
        return;
      }
      setInputs((i) => ({ ...i, [threadRecipientId]: "" }));
      router.refresh();
    });
  }

  if (threads.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-10 text-center">
        <MessageSquare className="mx-auto mb-2 h-8 w-8 text-muted-foreground/40" />
        <p className="text-sm text-muted-foreground">Одоогоор хариу ирсэнгүй</p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {threads.map((thread) => (
        <div key={thread.recipientId} className="rounded-xl border border-border bg-card">
          {/* Thread header */}
          <div className="border-b border-border px-6 py-3">
            <p className="text-sm font-medium text-foreground">
              <span className="text-muted-foreground">Хариу — </span>
              {thread.recipientName}
            </p>
          </div>

          {/* Messages */}
          <div className="divide-y divide-border">
            {thread.messages.map((r) => {
              const isSenderMsg = r.senderId !== r.threadRecipientId;
              return (
                <div
                  key={r.id}
                  className={`px-6 py-4 ${isSenderMsg ? "bg-muted/20" : ""}`}
                >
                  <div className="flex items-start gap-3">
                    <div className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      isSenderMsg ? "bg-primary/15 text-primary" : "bg-muted text-muted-foreground"
                    }`}>
                      {nameInitial(r.senderName)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="mb-1 flex items-baseline gap-2">
                        <span className="text-sm font-medium text-foreground">{r.senderName}</span>
                        <span className="text-xs text-muted-foreground">{formatDateTime(r.createdAt)}</span>
                      </div>
                      <RichTextContent html={r.body} />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Reply form for this thread */}
          <div className="border-t border-border px-6 py-4 space-y-2">
            <RichTextEditor
              value={inputs[thread.recipientId] ?? ""}
              onChange={(val) => setInputs((i) => ({ ...i, [thread.recipientId]: val }))}
              disabled={pending}
              minHeight={100}
              placeholder={`${thread.recipientName}-д хариу бичих...`}
              uploadImageFn={uploadLetterImage}
            />
            {errors[thread.recipientId] && (
              <p className="text-xs text-danger-emphasis">{errors[thread.recipientId]}</p>
            )}
            <div className="flex justify-end">
              <button
                type="button"
                disabled={pending || !inputs[thread.recipientId]?.trim()}
                onClick={() => handleReply(thread.recipientId)}
                className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
                title="Хариу илгээх"
              >
                <Send className="h-3.5 w-3.5" />
                Илгээх
              </button>
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

// ── Main export ───────────────────────────────────────────────

export function LetterReplySection({ letterId, isSender, senderName, replies }: Props) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-muted-foreground" />
        <h3 className="text-sm font-semibold text-foreground">
          Хариу{replies.length > 0 ? ` (${replies.length})` : ""}
        </h3>
      </div>
      {isSender ? (
        <SenderView letterId={letterId} replies={replies} />
      ) : (
        <RecipientView letterId={letterId} senderName={senderName} replies={replies} />
      )}
    </div>
  );
}
