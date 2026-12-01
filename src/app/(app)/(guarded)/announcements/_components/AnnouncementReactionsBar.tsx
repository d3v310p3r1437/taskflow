"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { toggleReaction } from "@/server/actions/announcements";
import { REACTION_TYPES, REACTION_EMOJIS, type ReactionType } from "@/db/schema/announcements";
import type { ReactionSummary } from "@/server/actions/announcements";
import { cn } from "@/lib/utils";

interface Props {
  announcementId: string;
  initialSummary: ReactionSummary;
  canReact:       boolean;
}

export function AnnouncementReactionsBar({ announcementId, initialSummary, canReact }: Props) {
  const [counts, setCounts]       = useState<ReactionSummary["counts"]>(initialSummary.counts);
  const [myReaction, setMyReaction] = useState<ReactionType | null>(initialSummary.myReaction);
  const [isPending, startTransition] = useTransition();

  const total = (Object.values(counts) as number[]).reduce((s, c) => s + c, 0);

  function handleReact(type: ReactionType) {
    if (!canReact || isPending) return;

    const prevCounts = { ...counts };
    const prevMine   = myReaction;
    const newCounts  = { ...counts };

    if (myReaction === type) {
      newCounts[type] = Math.max(0, newCounts[type] - 1);
      setMyReaction(null);
    } else {
      if (myReaction) newCounts[myReaction] = Math.max(0, newCounts[myReaction] - 1);
      newCounts[type] = newCounts[type] + 1;
      setMyReaction(type);
    }
    setCounts(newCounts);

    startTransition(async () => {
      const result = await toggleReaction(announcementId, type);
      if (!result.ok) {
        setCounts(prevCounts);
        setMyReaction(prevMine);
        toast.error(result.error);
      } else {
        setMyReaction(result.data.myReaction);
      }
    });
  }

  return (
    <div className="rounded-xl border border-border bg-card px-5 py-4 shadow-sm space-y-3">
      <div className="flex flex-wrap gap-2">
        {REACTION_TYPES.map((type) => {
          const isSelected = myReaction === type;
          const count      = counts[type];
          return (
            <button
              key={type}
              onClick={() => handleReact(type)}
              disabled={isPending}
              aria-pressed={isSelected}
              title={
                !canReact
                  ? "Та энэ зарлалын хүлээн авагч биш тул reaction дарах боломжгүй."
                  : undefined
              }
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm transition-all select-none",
                isSelected
                  ? "border-primary bg-primary/10 text-foreground font-medium ring-1 ring-primary/20"
                  : "border-border bg-muted/50 text-foreground",
                canReact && !isPending && "hover:bg-muted cursor-pointer",
                !canReact && "cursor-default",
                isPending && "opacity-60 cursor-not-allowed",
              )}
            >
              <span className="text-base leading-none">{REACTION_EMOJIS[type]}</span>
              {count > 0 && (
                <span
                  className={cn(
                    "text-xs tabular-nums",
                    isSelected ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  {count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {total > 0 && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-3 text-sm text-muted-foreground">
          {REACTION_TYPES.filter((t) => counts[t] > 0).map((type) => (
            <span key={type}>
              {REACTION_EMOJIS[type]} {counts[type]}
            </span>
          ))}
          <span className="text-xs">· Нийт {total}</span>
        </div>
      )}
    </div>
  );
}
