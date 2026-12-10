"use client";

import { useEffect, useRef, useState, useTransition, useCallback } from "react";
import { toast } from "sonner";
import { Loader2, SendHorizonal, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { getComments, addComment, deleteComment } from "@/server/actions/feed";
import type { CommentRow } from "@/server/actions/feed";
import { formatDateTime } from "@/lib/utils/format";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";

const VISIBLE_COMMENTS = 5;

interface Props {
  postId:          string;
  currentUserId:   string;
  onCountChanged:  (delta: number) => void;
  readOnly?:       boolean; // хажуу баганад: хуучин коммент харагдана, шинэ бичих UI нуух
}

export function CommentSection({ postId, currentUserId, onCountChanged, readOnly = false }: Props) {
  const [comments,    setComments]    = useState<CommentRow[]>([]);
  const [isLoading,   setIsLoading]   = useState(true);
  const [inputValue,  setInputValue]  = useState("");
  const [isPending,   startTransition] = useTransition();
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null);
  const [showAll,     setShowAll]     = useState(false);
  const [hasOlder,    setHasOlder]    = useState(false);   // FEED-003: серверт хуучин сэтгэгдэл үлдсэн
  const [loadingOlder, setLoadingOlder] = useState(false);
  const inputRef   = useRef<HTMLTextAreaElement>(null);
  const bottomRef  = useRef<HTMLDivElement>(null);

  // Сүүлийн VISIBLE_COMMENTS л ил; "цааш үзэх" дарж inline бүгд нээгдэнэ
  const hiddenCount     = Math.max(0, comments.length - VISIBLE_COMMENTS);
  const visibleComments = showAll || hiddenCount === 0 ? comments : comments.slice(-VISIBLE_COMMENTS);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    getComments(postId).then((result) => {
      if (cancelled) return;
      setIsLoading(false);
      if (result.ok) { setComments(result.data.comments); setHasOlder(result.data.hasMore); }
    });
    return () => { cancelled = true; };
  }, [postId]);

  // Scroll to bottom when comments load
  useEffect(() => {
    if (!isLoading) {
      bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  }, [isLoading]);

  function handleSubmit() {
    const trimmed = inputValue.trim();
    if (!trimmed || isPending) return;

    startTransition(async () => {
      const result = await addComment(postId, trimmed);
      if (result.ok) {
        setComments((prev) => [...prev, result.data]);
        setInputValue("");
        onCountChanged(1);
        setTimeout(() => bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
      } else {
        toast.error(result.error);
      }
    });
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
      e.preventDefault();
      handleSubmit();
    }
  }

  async function handleDeleteConfirm() {
    if (!deleteTarget) return;
    const id = deleteTarget;
    const result = await deleteComment(id);
    if (result.ok) {
      setComments((prev) => prev.filter((c) => c.id !== id));
      onCountChanged(-1);
      setDeleteTarget(null);
    } else {
      toast.error(result.error);
      setDeleteTarget(null);
    }
  }

  return (
    <div className="px-4 py-3 space-y-3">
      {/* Comment list */}
      {isLoading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
        </div>
      ) : comments.length === 0 ? (
        <p className="text-xs text-muted-foreground text-center py-3">
          Сэтгэгдэл байхгүй. Эхлэгч байна уу?
        </p>
      ) : (
        <div className="space-y-2.5">
          {(showAll || hiddenCount === 0) && hasOlder && (
            <button
              type="button"
              disabled={loadingOlder}
              onClick={async () => {
                const oldest = comments[0];
                if (!oldest) return;
                setLoadingOlder(true);
                const r = await getComments(postId, new Date(oldest.createdAt).toISOString());
                setLoadingOlder(false);
                if (r.ok) {
                  setComments((prev) => [...r.data.comments.filter((c) => !prev.some((p) => p.id === c.id)), ...prev]);
                  setHasOlder(r.data.hasMore);
                } else toast.error(r.error);
              }}
              className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
            >
              {loadingOlder ? "Ачаалж байна..." : "Өмнөх сэтгэгдлүүд"}
            </button>
          )}
          {!showAll && hiddenCount > 0 && (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
            >
              {hiddenCount} сэтгэгдэл цааш үзэх
            </button>
          )}
          {visibleComments.map((c) => (
            <div key={c.id} className="flex items-start gap-2 group">
              {/* Avatar */}
              {c.author.avatarUrl ? (
                <img
                  src={c.author.avatarUrl}
                  alt={c.author.displayName}
                  className="h-7 w-7 flex-shrink-0 rounded-full object-cover border border-border"
                />
              ) : (
                <div className="h-7 w-7 flex-shrink-0 rounded-full bg-primary/10 text-foreground flex items-center justify-center text-[10px] font-semibold border border-border">
                  {c.author.displayName.charAt(0).toUpperCase()}
                </div>
              )}

              <div className="flex-1 min-w-0">
                <div className="rounded-xl bg-muted px-3 py-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <p className="text-xs font-semibold leading-tight">{c.author.displayName}</p>
                    <p className="text-[10px] text-muted-foreground flex-shrink-0">{formatDateTime(c.createdAt)}</p>
                  </div>
                  <p className="text-sm mt-0.5 whitespace-pre-wrap break-words leading-snug">{c.content}</p>
                </div>
              </div>

              {c.canDelete && (
                <button
                  type="button"
                  onClick={() => setDeleteTarget(c.id)}
                  className="flex-shrink-0 opacity-0 group-hover:opacity-100 transition-opacity h-7 w-7 flex items-center justify-center rounded-lg text-muted-foreground hover:text-danger-emphasis hover:bg-muted"
                  title="Устгах"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          ))}
          <div ref={bottomRef} />
        </div>
      )}

      {/* Input (readOnly үед нуух — хажуу баганын карт) */}
      {!readOnly && (
      <div className="flex items-end gap-2">
        <textarea
          ref={inputRef}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Сэтгэгдэл бичих... (Ctrl+Enter)"
          rows={1}
          maxLength={1000}
          disabled={isPending}
          className={cn(
            "flex-1 resize-none rounded-xl border border-border bg-muted/40 px-3 py-2 text-sm",
            "placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary/40",
            "min-h-[36px] max-h-32 overflow-y-auto",
          )}
          style={{ height: "36px" }}
          onInput={(e) => {
            const el = e.currentTarget;
            el.style.height = "36px";
            el.style.height = `${Math.min(el.scrollHeight, 128)}px`;
          }}
        />
        <button
          type="button"
          onClick={handleSubmit}
          disabled={!inputValue.trim() || isPending}
          className={cn(
            "flex-shrink-0 h-9 w-9 flex items-center justify-center rounded-xl transition-colors",
            inputValue.trim() && !isPending
              ? "bg-primary text-primary-foreground hover:bg-primary/90"
              : "bg-muted text-muted-foreground cursor-not-allowed",
          )}
          title="Илгээх (Ctrl+Enter)"
        >
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <SendHorizonal className="h-4 w-4" />
          )}
        </button>
      </div>
      )}

      <ConfirmDialog
        open={!!deleteTarget}
        onOpenChange={(open) => { if (!open) setDeleteTarget(null); }}
        title="Сэтгэгдэл устгах уу?"
        description="Устгасан сэтгэгдлийг сэргээх боломжгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
}
