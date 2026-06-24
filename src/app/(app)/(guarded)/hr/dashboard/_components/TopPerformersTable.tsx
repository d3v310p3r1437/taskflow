"use client";

import { Star, Trophy } from "lucide-react";
import { cn } from "@/lib/utils";
import type { HrDashboardData } from "@/server/actions/hr-dashboard";

function StarDisplay({ rating }: { rating: number }) {
  const full = Math.round(rating);
  return (
    <span className="flex items-center gap-0.5">
      {Array.from({ length: 5 }).map((_, i) => (
        <Star
          key={i}
          className={cn(
            "h-3 w-3",
            i < full
              ? "fill-amber-400 text-amber-400"
              : "text-muted-foreground/25"
          )}
        />
      ))}
      <span className="ml-1 text-xs font-semibold tabular-nums text-foreground">
        {rating.toFixed(2)}
      </span>
    </span>
  );
}

const RANK_STYLES = [
  { bg: "bg-amber-500/15", text: "text-amber-500", ring: "ring-1 ring-amber-400/40" },
  { bg: "bg-slate-500/15",  text: "text-slate-400",  ring: "ring-1 ring-slate-400/30" },
  { bg: "bg-orange-500/15", text: "text-orange-400", ring: "ring-1 ring-orange-400/30" },
];

export function TopPerformersTable({ data }: { data: HrDashboardData }) {
  const { topPerformers, taskStats } = data;

  if (topPerformers.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
        Сонгосон интервалд 2+ даалгавар хааж, одоор үнэлэгдсэн ажилтан байхгүй байна.
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {taskStats.orgAvgStarRating != null && (
        <div className="flex items-center gap-2 rounded-lg bg-amber-500/10 px-4 py-2.5">
          <Star className="h-4 w-4 shrink-0 fill-amber-400 text-amber-400" />
          <span className="text-sm text-foreground">
            Байгууллагын дундаж:{" "}
            <span className="font-semibold text-amber-500">
              {taskStats.orgAvgStarRating.toFixed(2)} ★
            </span>
          </span>
        </div>
      )}

      <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
        {topPerformers.map((p, i) => {
          const rankStyle = RANK_STYLES[i] ?? null;
          return (
            <div
              key={p.userId}
              className={cn(
                "flex items-center gap-3 px-3 py-2.5 transition-colors hover:bg-muted/40",
                i < 3 && "bg-amber-500/5"
              )}
            >
              <div
                className={cn(
                  "flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  rankStyle
                    ? cn(rankStyle.bg, rankStyle.text, rankStyle.ring)
                    : "bg-muted text-muted-foreground"
                )}
              >
                {i < 3 ? <Trophy className="h-3.5 w-3.5" /> : i + 1}
              </div>

              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-foreground">
                  {p.lastName} {p.firstName}
                </p>
                {p.unitName && (
                  <p className="truncate text-[11px] text-muted-foreground">{p.unitName}</p>
                )}
              </div>

              <div className="flex flex-col items-end gap-0.5">
                <StarDisplay rating={p.avgStarRating} />
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  {p.closedCount} даалгавар
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
