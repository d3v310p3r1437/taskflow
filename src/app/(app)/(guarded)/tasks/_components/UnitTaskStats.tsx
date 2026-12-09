import Link from "next/link";
import { EmptyState } from "@/components/shared";
import type { UnitTaskStat } from "@/server/actions/tasks";
import { TASK_STATS_PERIODS, UNIT_TASK_VIEWS, tasksHref, type TaskStatsPeriod } from "@/lib/tasks/list-params";
import { cn } from "@/lib/utils";

const TIME_FILTER_LABELS: Record<TaskStatsPeriod, string> = {
  all:       "Бүх цаг",
  last30:    "Сүүлийн 30 хоног",
  thisMonth: "Энэ сар",
};

function StarDisplay({ value }: { value: number | null }) {
  if (value === null) return <span className="text-muted-foreground">—</span>;
  const filled = Math.round(value);
  return (
    <span className="inline-flex items-center gap-1">
      <span className="inline-flex gap-0.5 text-xs">
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className={n <= filled ? "text-star" : "text-muted-foreground/20"}>★</span>
        ))}
      </span>
      <span className="text-xs text-muted-foreground">{value.toFixed(1)}</span>
    </span>
  );
}

interface Props {
  /** Per-assignee aggregates from getUnitTasks (view=stats), ordered by average ★. */
  rows: UnitTaskStat[];
  period: TaskStatsPeriod;
}

/** RM-17: computed in SQL (GROUP BY assignee) — the rows are no longer sent to the browser. */
export function UnitTaskStats({ rows, period }: Props) {

  return (
    <div className="space-y-4">
      {/* Time filter */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-sm text-muted-foreground">Хугацаа:</span>
        <div className="flex gap-1">
          {TASK_STATS_PERIODS.map((f) => (
            <Link
              key={f}
              href={tasksHref({ tab: "unit", view: "stats", defaultView: UNIT_TASK_VIEWS[0], period: f })}
              scroll={false}
              prefetch={false}
              aria-current={period === f ? "page" : undefined}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                period === f
                  ? "bg-primary/10 text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {TIME_FILTER_LABELS[f]}
            </Link>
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
                    <span className="text-xs font-bold text-warning shrink-0 w-4">{i + 1}.</span>
                  )}
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground truncate">{row.name}</p>
                    {row.unitName && (
                      <p className="text-xs text-muted-foreground truncate">{row.unitName}</p>
                    )}
                  </div>
                </div>
                <span className="text-center text-success font-medium text-sm">
                  {row.closedCount}
                </span>
                <div className="flex justify-center">
                  <StarDisplay value={row.avgStar} />
                </div>
                <span className="text-center text-sm text-foreground">{row.activeCount}</span>
                <span className={`text-center text-sm font-medium ${
                  row.overdueCount > 0 ? "text-overdue" : "text-muted-foreground"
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
