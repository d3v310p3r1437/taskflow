"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Trash2, MessageSquare, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { deletePost } from "@/server/actions/feed";
import type { FeedPostRow } from "@/server/actions/feed";
import { formatDateTime } from "@/lib/utils/format";
import { FeedReactionBar } from "./FeedReactionBar";
import { CommentSection } from "./CommentSection";

interface Props {
  post:                  FeedPostRow;
  currentUserId:         string;
  onDeleted:             () => void;
  onReactionsUpdated:    (reactions: FeedPostRow["reactions"]) => void;
  onCommentCountChanged: (delta: number) => void;
  compact?:              boolean; // хажуу багана: шинэ коммент нуух (хуучин нь read-only)
}

export function KudosCard({
  post,
  currentUserId,
  onDeleted,
  onReactionsUpdated,
  onCommentCountChanged,
  compact = false,
}: Props) {
  const [showComments, setShowComments] = useState(false);
  const [deleteOpen,   setDeleteOpen]   = useState(false);

  const kudos        = post.kudos;
  const value        = kudos?.value ?? null;
  const recipients   = kudos?.recipients ?? [];
  const accentColor  = value?.color ?? "var(--accent)";

  async function handleDelete() {
    const result = await deletePost(post.id);
    if (result.ok) {
      toast.success("Пост устгагдлаа.");
      onDeleted();
    } else {
      toast.error(result.error);
      setDeleteOpen(false);
    }
  }

  return (
    <article
      className="rounded-xl border border-border bg-card shadow-sm overflow-hidden"
      style={{ borderTopColor: accentColor, borderTopWidth: "3px" }}
    >
      {/* Kudos banner */}
      <div className="px-4 pt-3 pb-2 flex items-center gap-2 bg-muted/30">
        <span className="text-lg">🏆</span>
        <div className="flex-1 min-w-0">
          {value && (
            <span
              className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold text-white"
              style={{ backgroundColor: accentColor }}
            >
              {value.icon && <span>{value.icon}</span>}
              {value.name}
            </span>
          )}
        </div>
        <span className="text-[10px] text-muted-foreground whitespace-nowrap">Магтаал</span>
        {post.canDelete && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 flex-shrink-0 text-muted-foreground hover:text-danger-emphasis"
            onClick={() => setDeleteOpen(true)}
            title="Устгах"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {/* Author → Recipients */}
      <div className="px-4 py-3 flex items-center gap-2 flex-wrap">
        {/* Author */}
        <div className="flex items-center gap-2">
          {post.author?.avatarUrl ? (
            <img
              src={post.author.avatarUrl}
              alt={post.author.displayName}
              className="h-8 w-8 rounded-full object-cover border border-border"
            />
          ) : (
            <div className="h-8 w-8 rounded-full bg-primary/10 text-foreground flex items-center justify-center text-xs font-semibold border border-border">
              {post.author?.displayName.charAt(0).toUpperCase() ?? "?"}
            </div>
          )}
          <div>
            <p className="text-sm font-semibold leading-tight">{post.author?.displayName ?? "Систем"}</p>
            <p className="text-[10px] text-muted-foreground">{formatDateTime(post.createdAt)}</p>
          </div>
        </div>

        {/* Arrow */}
        <ArrowRight className="h-4 w-4 text-muted-foreground flex-shrink-0" />

        {/* Recipients */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {recipients.map((r) => (
            <div key={r.userId} className="flex items-center gap-1.5">
              {r.avatarUrl ? (
                <img
                  src={r.avatarUrl}
                  alt={r.displayName}
                  className="h-8 w-8 rounded-full object-cover border-2"
                  style={{ borderColor: accentColor }}
                />
              ) : (
                <div
                  className="h-8 w-8 rounded-full flex items-center justify-center text-xs font-semibold text-white border-2"
                  style={{ backgroundColor: accentColor, borderColor: accentColor }}
                >
                  {r.displayName.charAt(0).toUpperCase()}
                </div>
              )}
              <p className="text-sm font-semibold">{r.displayName}</p>
            </div>
          ))}
        </div>
      </div>

      {/* Content */}
      {post.content && (
        <div className="px-4 pb-3">
          <p className="text-sm whitespace-pre-wrap break-words leading-relaxed text-muted-foreground italic">
            &ldquo;{post.content}&rdquo;
          </p>
        </div>
      )}

      {/* Reaction bar */}
      <div className="px-4 py-2 border-t border-border">
        <FeedReactionBar
          postId={post.id}
          reactions={post.reactions}
          currentUserId={currentUserId}
          onReactionsUpdated={onReactionsUpdated}
        />
      </div>

      {/* Comment toggle (compact: зөвхөн хуучин коммент байвал) */}
      {(!compact || post.commentCount > 0) && (
        <div className="px-4 pb-3">
          <button
            type="button"
            onClick={() => setShowComments((v) => !v)}
            className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
          >
            <MessageSquare className="h-3.5 w-3.5" />
            {post.commentCount > 0 ? `${post.commentCount} сэтгэгдэл` : "Сэтгэгдэл бичих"}
          </button>
        </div>
      )}

      {/* Comments */}
      {showComments && (
        <div className="border-t border-border bg-muted/20">
          <CommentSection
            postId={post.id}
            currentUserId={currentUserId}
            onCountChanged={onCommentCountChanged}
            readOnly={compact}
          />
        </div>
      )}

      {/* Confirm delete */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Магтаал устгах уу?"
        description="Устгасан магтаалыг сэргээх боломжгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDelete}
      />
    </article>
  );
}
