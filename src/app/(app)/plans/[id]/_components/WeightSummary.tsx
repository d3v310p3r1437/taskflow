"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import type { PlanItemRow } from "@/server/actions/plan-items";

interface WeightSummaryProps {
  items: PlanItemRow[];
  /** Map from parentId → parent title (null key = root group) */
  itemTitleMap: Record<string, string>;
}

type GroupInfo = {
  key: string;           // parentId or "__root__"
  label: string;
  sum: number;
  status: "ok" | "under" | "over";
};

export function WeightSummary({ items, itemTitleMap }: WeightSummaryProps) {
  const groups = useMemo<GroupInfo[]>(() => {
    const map: Record<string, number> = {};
    for (const item of items) {
      const key = item.parentId ?? "__root__";
      map[key] = (map[key] ?? 0) + parseFloat(item.weight ?? "0");
    }
    return Object.entries(map).map(([key, sum]) => ({
      key,
      label: key === "__root__" ? "Дээд түвшин" : (itemTitleMap[key] ?? "Дэд зорилтууд"),
      sum,
      status: Math.abs(sum - 100) < 0.01 ? "ok" : sum > 100 ? "over" : "under",
    }));
  }, [items, itemTitleMap]);

  if (groups.length === 0) return null;

  const hasIssue = groups.some((g) => g.status !== "ok");

  return (
    <div className={cn(
      "rounded-lg border p-3 space-y-2",
      hasIssue ? "border-warning/40 bg-warning/5" : "border-border bg-muted/30"
    )}>
      <p className="text-xs font-medium text-muted-foreground">Жингийн хураангуй</p>
      <div className="space-y-1.5">
        {groups.map((g) => (
          <WeightRow key={g.key} group={g} />
        ))}
      </div>
    </div>
  );
}

function WeightRow({ group }: { group: GroupInfo }) {
  const pct = Math.min(group.sum, 100);
  const isOver  = group.status === "over";
  const isUnder = group.status === "under";

  return (
    <div className="flex items-center gap-3">
      <span className="w-36 shrink-0 truncate text-xs text-foreground">{group.label}</span>
      {/* Progress bar */}
      <div className="flex-1 overflow-hidden rounded-full bg-muted h-2">
        <div
          className={cn(
            "h-2 rounded-full transition-all",
            isOver  ? "bg-destructive" :
            isUnder ? "bg-[hsl(38_95%_50%)]" :
                      "bg-[hsl(142_72%_40%)]"
          )}
          style={{ width: `${pct}%` }}
        />
      </div>
      {/* Label */}
      <span className={cn(
        "w-28 shrink-0 text-right text-xs font-medium",
        isOver  ? "text-destructive" :
        isUnder ? "text-[hsl(32_95%_35%)] dark:text-[hsl(38_80%_60%)]" :
                  "text-[hsl(142_72%_29%)] dark:text-[hsl(142_60%_60%)]"
      )}>
        {group.sum.toFixed(1)}% / 100%
        {isOver  && <span className="ml-1">(хэтэрсэн)</span>}
        {isUnder && <span className="ml-1">(дутуу {(100 - group.sum).toFixed(1)}%)</span>}
      </span>
    </div>
  );
}
