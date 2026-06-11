"use client";

import { useMemo, useState } from "react";
import { EmptyState } from "@/components/shared";
import type { UnitTask } from "@/server/actions/tasks";

type TimeFilter = "all" | "last30" | "thisMonth";

const TIME_FILTER_LABELS: Record<TimeFilter, string> = {
  all:       "Бүх цаг",
  last30:    "Сүүлийн 30 хоног",
  thisMonth: "Энэ сар",
};

type StatRow = {
  assigneeId: string;
  name: string;
  unitName: string | null;
  closedCount: number;
  avgStar: number | null;
  overdueCount: number;
  activeCount: number;
};

function computeStats(tasks: UnitTask[], timeFilter: TimeFilter): StatRow[] {
  const now = new Date();

  let closedSince: Date | null = null;
  if (timeFilter === "last30") {
    closedSince = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  } else if (timeFilter === "thisMonth") {
    closedSince = new Date(now.getFullYear(), now.getMonth(), 1);
  }

  const map = new Map<string, {
    name: string;
    unitName: string | null;
    stars: number[];
    closedCount: number;
    activeCount: number;
    overdueCount: number;
  }>();

  for (const t of tasks) {
    if (!map.has(t.assigneeId)) {
      map.set(t.assigneeId, {
        name:         `${t.assigneeLastName} ${t.assigneeFirstName}`,
        unitName:     t.unitName,
        stars:        [],
        closedCount:  0,
        activeCount:  0,
        overdueCount: 0,
      });
    }
    const e = map.get(t.assigneeId)!;
    if (e.unitName === null && t.unitName !== null) e.unitName = t.unitName;

    if (t.status === "closed") {
      const inRange = !closedSince || (t.closedAt && new Date(t.closedAt) >= closedSince);
      if (inRange) {
        e.closedCount++;
        if (t.starRating !== null) e.stars.push(t.starRating);
      }
    } else if (["new", "in_progress", "returned"].includes(t.status)) {
      e.activeCount++;
      if (t.dueDate && new Date(t.dueDate) < now) e.overdueCount++;
    }
  }

  return [...map.entries()]
    .map(([assigneeId, e]) => ({
      assigneeId,
      name:         e.name,
      unitName:     e.unitName,
      closedCount:  e.closedCount,
      avgStar:      e.stars.length > 0
        ? e.stars.reduce((a, b) => a + b, 0) / e.stars.length
        : null,
      overdueCount: e.overdueCount,
      activeCount:  e.activeCount,
    }))
    .sort((a, b) => {
      if (a.avgStar === null && b.avgStar === null) return 0;
      if (a.avgStar === null) return 1;
      if (b.avgStar === null) return -1;
      return b.avgStar - a.avgStar;
    });
}

function StarDisplay({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  const filled = Math.round(value);
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-flex gap-0.5 text-xs">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={n <= filled ? "text-yellow-400" : "text-muted-foreground/20"}>★</span>
        ))}
      </span>
      <span className="text-xs text-muted-foreground">{value.toFixed(1)}</span>
    </span>
  );
}

interface Props {
  tasks: UnitTask[];
}

export function UnitTaskStats({ tasks }: Props) {
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");

  const rows = useMemo(() => computeStats(tasks, timeFilter), [tasks, timeFilter]);

  return (
    <div className="space-y-4">
      {/* Time filter */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Хугацаа:</span>
        <div className="flex gap-1">
          {(["all", "last30", "thisMonth"] as TimeFilter[]).map((f) => (
            <button
              key={f}
              onClick={() => setTimeFilter(f)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
                timeFilter === f
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground"
              }`}
            >
              {TIME_FILTER_LABELS[f]}
            </button>
          ))}
        </div>
        <span className="text-xs text-muted-foreground ml-1">
          (хаагдсан тоо, дундаж ★ — тухайн хугацаанд)
        </span>
      </div>

      {rows.length === 0 ? (
        <EmptyState title="Мэдээлэл байхгүй" description="Нэгжид одоогоор даалгавар байхгүй байна." />
      ) : (
        <div className="rounded-xl border border-border overflow-hidden">
          {/* Header */}
          <div className="grid grid-cols-[1fr_80px_100px_80px_80px] gap-3 bg-muted/40 px-4 py-2.5 text-xs font-semibold text-muted-foreground uppercase tracking-wide">
            <span>Ажилтан</span>
            <span className="text-center">Хаагдсан</span>
            <span className="text-center">Дундаж ★</span>
            <span className="text-center">Идэвхтэй</span>
            <span className="text-center">Хэтэрсэн</span>
          </div>

          <div className="divide-y divide-border">
            {rows.map((row, i) => (
              <div
                key={row.assigneeId}
                className="grid grid-cols-[1fr_80px_100px_80px_80px] gap-3 items-center px-4 py-3 hover:bg-muted/20 transition-colors"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {i < 3 && row.avgStar !== null && (
                    <span className="text-xs font-bold text-amber-500 shrink-0 w-4">{i + 1}.</span>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{row.name}</p>
                    {row.unitName && (
                      <p className="text-xs text-muted-foreground truncate">{row.unitName}</p>
                    )}
                  </div>
                </div>
                <span className="text-center text-emerald-600 dark:text-emerald-400 font-medium text-sm">
                  {row.closedCount}
                </span>
                <div className="flex justify-center">
                  <StarDisplay value={row.avgStar} />
                </div>
                <span className="text-center text-sm text-foreground">{row.activeCount}</span>
                <span className={`text-center text-sm font-medium ${
                  row.overdueCount > 0 ? "text-red-600 dark:text-red-400" : "text-muted-foreground"
                }`}>
                  {row.overdueCount > 0 ? row.overdueCount : "—"}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
