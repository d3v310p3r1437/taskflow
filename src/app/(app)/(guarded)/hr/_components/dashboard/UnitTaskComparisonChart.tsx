"use client";

import { Star, AlertTriangle, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";
import type { HrDashboardData } from "@/server/actions/hr-dashboard";

const UNIT_COLORS = [
  "hsl(var(--chart-8))", "hsl(var(--chart-3))", "hsl(var(--chart-5))", "hsl(var(--chart-4))", "hsl(var(--chart-2))",
  "hsl(var(--chart-1))", "hsl(var(--danger))", "hsl(var(--chart-6))", "hsl(var(--chart-7))", "hsl(var(--success))",
];

export function UnitTaskComparisonChart({ data }: { data: HrDashboardData }) {
  const units = data.unitTaskComparison;

  if (units.length === 0) {
    return (
      <div className="rounded-lg border border-dashed border-border py-10 text-center text-sm text-muted-foreground">
        Тохирох мэдээлэл байхгүй байна.
      </div>
    );
  }

  const maxClosed = Math.max(...units.map((u) => u.closedCount), 1);

  return (
    // Багана бүрийн тогтмол px өргөн (140+84+64) нарийн дэлгэцэд нэгжийн нэрийг бүрэн шахдаг тул
    // squeeze хийхийн оронд хэвтээ гүйлгэдэг болгов — desktop-д min-w хүрэлцээтэй тул нөлөөлөхгүй.
    <div className="overflow-x-auto">
      <div className="min-w-[420px] space-y-1">
        {/* Header */}
        <div className="grid grid-cols-[1fr_140px_84px_64px] gap-2 px-2 pb-1 text-[11px] font-medium text-muted-foreground">
          <span>Нэгж</span>
          <span className="text-center">Хаасан даалгавар</span>
          <span className="text-center">Дундаж ★</span>
          <span className="text-center">Хэтэрсэн</span>
        </div>

        <div className="divide-y divide-border rounded-lg border border-border overflow-hidden">
          {units.map((u, i) => {
            const color = UNIT_COLORS[i % UNIT_COLORS.length];
            const barPct = Math.round((u.closedCount / maxClosed) * 100);

            return (
              <div
                key={u.unitId}
                className="grid grid-cols-[1fr_140px_84px_64px] items-center gap-2 px-2 py-2.5 hover:bg-muted/40 transition-colors"
              >
                {/* Unit name */}
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: color }}
                  />
                  <span className="truncate text-sm text-foreground">{u.unitName}</span>
                </div>

                {/* Closed bar + count */}
                <div className="flex items-center gap-2">
                  <div className="h-4 flex-1 overflow-hidden rounded-sm bg-muted">
                    <div
                      className="h-full rounded-sm transition-all duration-300"
                      style={{
                        width: `${barPct}%`,
                        backgroundColor: color,
                        opacity: 0.75,
                      }}
                    />
                  </div>
                  <span
                    className={cn(
                      "w-5 shrink-0 text-right text-xs tabular-nums font-medium",
                      u.closedCount > 0 ? "text-foreground" : "text-muted-foreground"
                    )}
                  >
                    {u.closedCount}
                  </span>
                </div>

                {/* Avg star */}
                <div className="flex justify-center">
                  {u.avgStarRating != null ? (
                    <span className="flex items-center gap-0.5 text-xs font-semibold text-warning">
                      <Star className="h-3 w-3 fill-warning text-warning" />
                      {u.avgStarRating.toFixed(1)}
                    </span>
                  ) : (
                    <span className="text-xs text-muted-foreground">—</span>
                  )}
                </div>

                {/* Overdue */}
                <div className="flex justify-center">
                  {u.overdueCount > 0 ? (
                    <span className="flex items-center gap-0.5 text-xs font-semibold text-danger">
                      <AlertTriangle className="h-3 w-3" />
                      {u.overdueCount}
                    </span>
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
