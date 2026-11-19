"use client";

import Link from "next/link";
import { Sparkles, ChevronRight, CheckCircle2, Clock } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { REVIEW_RELATIONSHIP_LABELS } from "@/db/schema/review360";
import { formatDate } from "@/lib/utils/format";
import type { MyReviewItem } from "@/server/actions/review-take";

interface Props {
  items: MyReviewItem[];
}

export function MyReviewsClient({ items }: Props) {
  if (items.length === 0) {
    return (
      <EmptyState
        icon={Sparkles}
        title="Санал өгөх даалгавар алга"
        description="Танд одоогоор 360° санал өгөх томилолт ирээгүй байна."
      />
    );
  }

  return (
    <div className="space-y-3">
      {items.map((it) => {
        const submitted = it.status === "submitted";
        const expired = it.status === "expired";
        return (
          <Link
            key={it.assignmentId}
            href={`/evaluations/360/review/${it.assignmentId}`}
            className="flex items-center gap-4 rounded-xl border border-border bg-card p-4 shadow-sm transition-colors hover:bg-muted/40"
          >
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary">
              <Sparkles className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <p className="text-sm font-semibold text-foreground truncate">{it.subjectName}</p>
                <span className="inline-flex items-center rounded bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                  {REVIEW_RELATIONSHIP_LABELS[it.relationship]}
                </span>
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground truncate">
                {it.cycleTitle} · {formatDate(it.periodStart)} – {formatDate(it.periodEnd)}
              </p>
            </div>
            {submitted ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-green-100 px-2.5 py-1 text-[11px] font-medium text-green-700 dark:bg-green-950 dark:text-green-400">
                <CheckCircle2 className="h-3.5 w-3.5" /> Өгсөн
              </span>
            ) : expired ? (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                Хугацаа дууссан
              </span>
            ) : (
              <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-medium text-amber-700 dark:bg-amber-950 dark:text-amber-400">
                <Clock className="h-3.5 w-3.5" /> Хүлээгдэж буй
              </span>
            )}
            <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
          </Link>
        );
      })}
    </div>
  );
}
