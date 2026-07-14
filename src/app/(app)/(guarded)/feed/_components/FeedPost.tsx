"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Trash2, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { deletePost } from "@/server/actions/feed";
import type { FeedPostRow } from "@/server/actions/feed";
import { formatDateTime } from "@/lib/utils/format";
import { MediaGrid } from "./MediaGrid";
import { FeedReactionBar } from "./FeedReactionBar";
import { CommentSection } from "./CommentSection";
import { KudosCard } from "./KudosCard";
import { AutoCelebrationCard } from "./AutoCelebrationCard";
import { PollCard } from "./PollCard";

interface Props {
  post:             FeedPostRow;
  currentUserId:    string;
  onDeleted:        () => void;
  onReactionsUpdated: (reactions: FeedPostRow["reactions"]) => void;
  onCommentCountChanged: (delta: number) => void;
  onPollVoted: (postId: string, myVoteOptionIds: string[]) => void;
}

export function FeedPost({
  post,
  currentUserId,
  onDeleted,
  onReactionsUpdated,
  onCommentCountChanged,
  onPollVoted,
}: Props) {
  if (post.type === "kudos") {
    return (
      <KudosCard
        post={post}
        currentUserId={currentUserId}
        onDeleted={onDeleted}
        onReactionsUpdated={onReactionsUpdated}
        onCommentCountChanged={onCommentCountChanged}
      />
    );
  }

  if (post.type === "auto") {
    return (
      <AutoCelebrationCard
        post={post}
        currentUserId={currentUserId}
        onDeleted={onDeleted}
        onReactionsUpdated={onReactionsUpdated}
        onCommentCountChanged={onCommentCountChanged}
      />
    );
  }

  if (post.type === "poll") {
    return (
      <PollCard
        post={post}
        currentUserId={currentUserId}
        onDeleted={onDeleted}
        onReactionsUpdated={onReactionsUpdated}
        onCommentCountChanged={onCommentCountChanged}
        onPollVoted={onPollVoted}
      />
    );
  }

  const [showComments, setShowComments] = useState(false);
  const [deleteOpen,   setDeleteOpen]   = useState(false);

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
    <article className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 p-4 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          {post.author?.avatarUrl ? (
            <img
              src={post.author.avatarUrl}
              alt={post.author.displayName}
              className="h-10 w-10 flex-shrink-0 rounded-full object-cover border border-border"
            />
          ) : (
            <div className="h-10 w-10 flex-shrink-0 rounded-full bg-primary/10 text-primary flex items-center justify-center text-sm font-semibold border border-border">
              {post.author?.displayName.charAt(0).toUpperCase() ?? "?"}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-sm leading-tight truncate">{post.author?.displayName ?? "Систем"}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(post.createdAt)}</p>
          </div>
        </div>

        {post.canDelete && (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 flex-shrink-0 text-muted-foreground hover:text-destructive"
            onClick={() => setDeleteOpen(true)}
            title="Устгах"
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        )}
      </div>

      {/* Content */}
      {post.content && (
        <div className="px-4 pb-3">
          <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">{post.content}</p>
        </div>
      )}

      {/* Media */}
      {post.media.length > 0 && (
        <div className="border-t border-border">
          <MediaGrid media={post.media} />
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

      {/* Footer: comment toggle */}
      <div className="px-4 pb-3">
        <button
          type="button"
          onClick={() => setShowComments((v) => !v)}
          className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
        >
          <MessageSquare className="h-3.5 w-3.5" />
          {post.commentCount > 0
            ? `${post.commentCount} сэтгэгдэл`
            : "Сэтгэгдэл бичих"}
        </button>
      </div>

      {/* Comments */}
      {showComments && (
        <div className="border-t border-border bg-muted/20">
          <CommentSection
            postId={post.id}
            currentUserId={currentUserId}
            onCountChanged={onCommentCountChanged}
          />
        </div>
      )}

      {/* Confirm delete */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Пост устгах уу?"
        description="Устгасан постыг сэргээх боломжгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDelete}
      />
    </article>
  );
}
