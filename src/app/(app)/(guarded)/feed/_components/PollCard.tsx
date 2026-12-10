"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Trash2, MessageSquare, Clock, Users, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { deletePost } from "@/server/actions/feed";
import { votePoll } from "@/server/actions/feed-poll";
import type { FeedPostRow, PollData, PollOption } from "@/server/actions/feed";
import { formatDateTime } from "@/lib/utils/format";
import { FeedReactionBar } from "./FeedReactionBar";
import { CommentSection } from "./CommentSection";
import { cn } from "@/lib/utils";

interface Props {
  post:                  FeedPostRow;
  currentUserId:         string;
  onDeleted:             () => void;
  onReactionsUpdated:    (reactions: FeedPostRow["reactions"]) => void;
  onCommentCountChanged: (delta: number) => void;
  onPollVoted:           (postId: string, myVoteOptionIds: string[]) => void;
  compact?:              boolean; // хажуу багана: шинэ коммент нуух (хуучин нь read-only)
}

function PollOptionRow({
  option,
  total,
  isSelected,
  isClosed,
  isPending,
  hasVoted,
  isAnonymous,
  multipleChoice,
  onClick,
}: {
  option:         PollOption;
  total:          number;
  isSelected:     boolean;
  isClosed:       boolean;
  isPending:      boolean;
  hasVoted:       boolean;
  isAnonymous:    boolean;
  multipleChoice: boolean;
  onClick:        () => void;
}) {
  const pct      = total > 0 ? Math.round((option.voteCount / total) * 100) : 0;
  const showBar  = hasVoted || isClosed;
  const disabled = isClosed || isPending;

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "relative w-full text-left rounded-lg border px-4 py-2.5 text-sm transition-colors overflow-hidden",
        isSelected
          ? "border-primary bg-primary/10 font-medium"
          : "border-border hover:bg-muted/50",
        isClosed  && "cursor-default",
        isPending && !isClosed && "cursor-wait opacity-70",
      )}
    >
      {/* Progress fill */}
      {showBar && (
        <span
          className="absolute inset-y-0 left-0 bg-primary/15 rounded-lg transition-all"
          style={{ width: `${pct}%` }}
        />
      )}
      <span className="relative flex items-center justify-between gap-2">
        <span className="flex items-center gap-2">
          {multipleChoice ? (
            <span className={cn(
              "h-4 w-4 rounded border flex items-center justify-center flex-shrink-0 text-[10px]",
              isSelected ? "bg-primary border-primary text-primary-foreground" : "border-border",
            )}>
              {isSelected && "✓"}
            </span>
          ) : (
            <span className={cn(
              "h-4 w-4 rounded-full border flex items-center justify-center flex-shrink-0",
              isSelected ? "border-primary" : "border-border",
            )}>
              {isSelected && <span className="h-2 w-2 rounded-full bg-primary" />}
            </span>
          )}
          {option.text}
        </span>
        {showBar && (
          <span className="text-xs text-muted-foreground whitespace-nowrap">
            {pct}% · {option.voteCount}
          </span>
        )}
      </span>

      {/* Voter names (non-anonymous) */}
      {showBar && !isAnonymous && option.voters.length > 0 && (
        <p className="relative text-[10px] text-muted-foreground mt-1 truncate">
          {option.voters.slice(0, 5).map((v) => v.displayName).join(", ")}
          {option.voters.length > 5 && ` +${option.voters.length - 5}`}
        </p>
      )}
    </button>
  );
}

export function PollCard({
  post,
  currentUserId,
  onDeleted,
  onReactionsUpdated,
  onCommentCountChanged,
  onPollVoted,
  compact = false,
}: Props) {
  const poll = post.poll as PollData;

  const [showComments,  setShowComments]  = useState(false);
  const [deleteOpen,    setDeleteOpen]    = useState(false);
  const [selectedIds,   setSelectedIds]   = useState<Set<string>>(new Set(poll.myVoteOptionIds));
  const [submitting,    startTransition]  = useTransition();

  const hasVoted  = poll.myVoteOptionIds.length > 0;
  const isClosed  = poll.isClosed;
  const showResult = hasVoted || isClosed;

  function toggleOption(id: string) {
    if (isClosed) return;

    if (!poll.multipleChoice) {
      // Single choice: immediately vote (or change vote) on click
      setSelectedIds(new Set([id]));
      submitVote([id]);
    } else {
      setSelectedIds((prev) => {
        const next = new Set(prev);
        if (next.has(id)) next.delete(id); else next.add(id);
        return next;
      });
    }
  }

  function submitVote(ids?: string[]) {
    const toVote = ids ?? [...selectedIds];
    startTransition(async () => {
      const result = await votePoll(poll.id, toVote);
      if (result.ok) {
        onPollVoted(post.id, result.data.myVoteOptionIds);
      } else {
        toast.error(result.error);
      }
    });
  }

  async function handleDelete() {
    const result = await deletePost(post.id);
    if (result.ok) {
      toast.success("Санал асуулга устгагдлаа.");
      onDeleted();
    } else {
      toast.error(result.error);
      setDeleteOpen(false);
    }
  }

  const closesLabel = poll.closesAt
    ? isClosed
      ? `Дууссан: ${formatDateTime(poll.closesAt)}`
      : `Дуусах: ${formatDateTime(poll.closesAt)}`
    : null;

  return (
    <article className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-3 p-4 pb-2">
        <div className="flex items-center gap-3 min-w-0">
          {post.author?.avatarUrl ? (
            <img
              src={post.author.avatarUrl}
              alt={post.author.displayName}
              className="h-9 w-9 flex-shrink-0 rounded-full object-cover border border-border"
            />
          ) : (
            <div className="h-9 w-9 flex-shrink-0 rounded-full bg-primary/10 text-foreground flex items-center justify-center text-sm font-semibold border border-border">
              {post.author?.displayName.charAt(0).toUpperCase() ?? "?"}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-sm leading-tight">{post.author?.displayName ?? "Систем"}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(post.createdAt)}</p>
          </div>
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <span className="text-[10px] font-medium text-muted-foreground border border-border rounded px-1.5 py-0.5">📊 Санал</span>
          {post.canDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-7 w-7 text-muted-foreground hover:text-danger-emphasis"
              onClick={() => setDeleteOpen(true)}
              title="Устгах"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </Button>
          )}
        </div>
      </div>

      {/* Question */}
      <div className="px-4 pt-1 pb-3">
        <p className="font-semibold text-sm leading-relaxed">{poll.question}</p>
        <div className="flex items-center gap-3 mt-1 text-[11px] text-muted-foreground flex-wrap">
          <span className="flex items-center gap-1">
            <Users className="h-3 w-3" />
            {poll.totalVotes} санал
          </span>
          {poll.isAnonymous && (
            <span className="flex items-center gap-1">
              <EyeOff className="h-3 w-3" />
              Нэргүй
            </span>
          )}
          {closesLabel && (
            <span className={cn("flex items-center gap-1", isClosed && "text-danger-emphasis")}>
              <Clock className="h-3 w-3" />
              {closesLabel}
            </span>
          )}
        </div>
      </div>

      {/* Options */}
      <div className="px-4 pb-3 space-y-2">
        {poll.options.map((opt) => (
          <PollOptionRow
            key={opt.id}
            option={opt}
            total={poll.totalVotes}
            isSelected={selectedIds.has(opt.id)}
            isClosed={isClosed}
            isPending={submitting}
            hasVoted={showResult}
            isAnonymous={poll.isAnonymous}
            multipleChoice={poll.multipleChoice}
            onClick={() => toggleOption(opt.id)}
          />
        ))}

        {/* Multi-choice confirm button */}
        {poll.multipleChoice && !isClosed && selectedIds.size > 0 && (
          <Button
            size="sm"
            className="w-full mt-1"
            disabled={submitting}
            onClick={() => submitVote()}
          >
            {submitting ? "Хадгалж байна..." : `Санал илгээх (${selectedIds.size})`}
          </Button>
        )}
      </div>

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

      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title="Санал асуулга устгах уу?"
        description="Устгасан санал асуулгыг сэргээх боломжгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDelete}
      />
    </article>
  );
}
