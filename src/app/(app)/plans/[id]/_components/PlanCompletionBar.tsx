"use client";

import { cn } from "@/lib/utils";
import type { PlanCompletion } from "@/server/actions/fulfillments";

interface Props {
  completion: PlanCompletion;
  usesWeighting: boolean;
}

export function PlanCompletionBar({ completion, usesWeighting }: Props) {
  const { officialPct, preliminaryPct, approvedCount, submittedCount, totalItems } = completion;

  const hasAny = approvedCount > 0 || submittedCount > 0;

  return (
    <div className="rounded-lg border border-border bg-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-sm font-medium text-foreground">
          Төлөвлөгөөний нийт биелэлт
          {usesWeighting && (
            <span className="ml-1 text-xs text-muted-foreground">(жигнэсэн)</span>
          )}
        </span>
        <div className="flex items-center gap-3 text-sm">
          {submittedCount > 0 && (
            <span className="text-muted-foreground text-xs">
              Урьдчилсан:{" "}
              <span className="font-semibold text-foreground">
                {preliminaryPct.toFixed(1)}%
              </span>
            </span>
          )}
          <span className={cn(
            "font-semibold text-base",
            officialPct >= 90 ? "text-green-600 dark:text-green-400" :
            officialPct >= 60 ? "text-yellow-600 dark:text-yellow-400" :
            "text-foreground"
          )}>
            {officialPct.toFixed(1)}%
          </span>
        </div>
      </div>

      {/* Progress bar */}
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-muted">
        {/* Preliminary bar (lighter, behind official) */}
        {preliminaryPct > officialPct && (
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]/30 transition-all duration-500"
            style={{ width: `${Math.min(100, preliminaryPct)}%` }}
          />
        )}
        {/* Official bar */}
        <div
          className={cn(
            "absolute inset-y-0 left-0 rounded-full transition-all duration-500",
            officialPct >= 90 ? "bg-green-500" :
            officialPct >= 60 ? "bg-yellow-500" :
            "bg-[var(--accent)]"
          )}
          style={{ width: `${Math.min(100, officialPct)}%` }}
        />
      </div>

      {/* Legend */}
      {hasAny && (
        <div className="flex flex-wrap items-center gap-4 text-xs text-muted-foreground">
          <span className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)] inline-block" />
            Баталгаажсан: {approvedCount} зорилт
          </span>
          {submittedCount > 0 && (
            <span className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-full bg-[var(--accent)]/30 border border-[var(--accent)]/50 inline-block" />
              Батлагдахыг хүлээж буй: {submittedCount} зорилт
            </span>
          )}
          <span className="ml-auto">Нийт: {totalItems} зорилт</span>
        </div>
      )}

      {!hasAny && (
        <p className="text-xs text-muted-foreground">
          Одоогоор биелэлт бүртгэгдээгүй байна.
        </p>
      )}
    </div>
  );
}
