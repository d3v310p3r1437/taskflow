"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Trash2, MessageSquare } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { deletePost } from "@/server/actions/feed";
import type { FeedPostRow } from "@/server/actions/feed";
import { formatDateTime } from "@/lib/utils/format";
import { BadgeMedal } from "@/components/badges/BadgeMedal";
import { FeedReactionBar } from "./FeedReactionBar";
import { CommentSection } from "./CommentSection";

const AUTO_CONFIG: Record<string, { icon: string; label: string; bgClass: string; accentColor: string }> = {
  birthday:     { icon: "🎂", label: "Төрсөн өдрийн баяр",  bgClass: "bg-pink-50 dark:bg-pink-950/30",   accentColor: "var(--color-pink-400)" },
  anniversary:  { icon: "🎉", label: "Ажилласан жилийн ой", bgClass: "bg-amber-50 dark:bg-amber-950/30", accentColor: "var(--color-amber-400)" },
  new_employee: { icon: "👋", label: "Хамт олонд нэгдлээ",  bgClass: "bg-green-50 dark:bg-green-950/30", accentColor: "var(--color-emerald-400)" },
  promotion:    { icon: "⬆️", label: "Албан тушаал дэвшил", bgClass: "bg-blue-50 dark:bg-blue-950/30",   accentColor: "var(--color-blue-400)" },
  badge_tier:   { icon: "🏅", label: "Шинэ цол",            bgClass: "bg-amber-50 dark:bg-amber-950/30", accentColor: "var(--badge-gold)" },
};

interface Props {
  post:                  FeedPostRow;
  currentUserId:         string;
  onDeleted:             () => void;
  onReactionsUpdated:    (reactions: FeedPostRow["reactions"]) => void;
  onCommentCountChanged: (delta: number) => void;
  compact?:              boolean; // хажуу багана: шинэ коммент нуух (хуучин нь read-only)
}

export function AutoCelebrationCard({
  post,
  currentUserId,
  onDeleted,
  onReactionsUpdated,
  onCommentCountChanged,
  compact = false,
}: Props) {
  const [showComments, setShowComments] = useState(false);
  const [deleteOpen,   setDeleteOpen]   = useState(false);

  const auto    = post.auto;
  const autoKey = auto?.autoType ?? "birthday";
  const cfg     = AUTO_CONFIG[autoKey] ?? AUTO_CONFIG.birthday;
  const subject = auto?.subjectUser;
  const medal   = auto?.autoType === "badge_tier" ? auto.badge : undefined;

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
      style={{ borderTopColor: cfg.accentColor, borderTopWidth: "3px" }}
    >
      {/* Banner */}
      <div className={`px-4 pt-3 pb-2 flex items-center gap-2 ${cfg.bgClass}`}>
        <span className="text-xl">{cfg.icon}</span>
        <span className="text-xs font-semibold text-foreground/70 flex-1">{cfg.label}</span>
        <span className="text-[10px] text-muted-foreground">Автомат</span>
        {post.canDelete && (
          <Button
            variant="ghost"
            size="icon"
            className="h-7 w-7 flex-shrink-0 text-muted-foreground hover:text-destructive"
            onClick={() => setDeleteOpen(true)}
            title="Устгах"
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>

      {/* badge_tier — медаль тод харуулах */}
      {medal && subject && (
        <div className="px-4 py-3 flex items-center gap-4">
          <BadgeMedal
            coreIcon={medal.coreIcon}
            tierIcon={medal.tierIcon}
            tierLevel={medal.tierLevel}
            color={medal.tierColor}
            size="xl"
            showLevel
          />
          <div className="min-w-0">
            <p className="font-semibold text-base leading-tight truncate">{subject.displayName}</p>
            <p className="text-sm font-medium" style={{ color: medal.tierColor }}>{medal.tierName}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(post.createdAt)}</p>
          </div>
        </div>
      )}

      {/* Subject user (медаль байхгүй авто постууд) */}
      {subject && !medal && (
        <div className="px-4 py-3 flex items-center gap-3">
          {subject.avatarUrl ? (
            <img
              src={subject.avatarUrl}
              alt={subject.displayName}
              className="h-12 w-12 flex-shrink-0 rounded-full object-cover border-2"
              style={{ borderColor: cfg.accentColor }}
            />
          ) : (
            <div
              className="h-12 w-12 flex-shrink-0 rounded-full flex items-center justify-center text-sm font-bold text-white border-2"
              style={{ backgroundColor: cfg.accentColor, borderColor: cfg.accentColor }}
            >
              {subject.displayName.charAt(0).toUpperCase()}
            </div>
          )}
          <div>
            <p className="font-semibold text-base leading-tight">{subject.displayName}</p>
            <p className="text-xs text-muted-foreground">{formatDateTime(post.createdAt)}</p>
          </div>
        </div>
      )}

      {/* Message */}
      <div className="px-4 pb-3">
        <p className="text-sm leading-relaxed">{post.content}</p>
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
            {post.commentCount > 0 ? `${post.commentCount} сэтгэгдэл` : "Баяр хүргэх"}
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
        title="Автомат пост устгах уу?"
        description="Устгасан постыг сэргээх боломжгүй."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDelete}
      />
    </article>
  );
}
