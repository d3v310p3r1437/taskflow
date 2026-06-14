import { CalendarOff } from "lucide-react";
import Link from "next/link";
import { LEAVE_TYPE_LABELS } from "@/db/schema";
import type { HrDashboardData } from "@/server/actions/hr-dashboard";

const LEAVE_COLORS: Record<string, { pill: string; dot: string }> = {
  maternity:   { pill: "bg-pink-100 text-pink-700 dark:bg-pink-900/30 dark:text-pink-300",   dot: "bg-pink-500" },
  childcare:   { pill: "bg-purple-100 text-purple-700 dark:bg-purple-900/30 dark:text-purple-300", dot: "bg-purple-500" },
  unpaid_long: { pill: "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-300", dot: "bg-orange-500" },
  training:    { pill: "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",   dot: "bg-blue-500" },
  medical:     { pill: "bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-300",       dot: "bg-red-500" },
};

const DEFAULT_COLOR = { pill: "bg-muted text-muted-foreground", dot: "bg-muted-foreground" };

function formatDate(d: string | null) {
  if (!d) return "—";
  const [y, m, day] = d.split("-");
  return `${y}.${m}.${day}`;
}

type Props = Pick<HrDashboardData, "leaveByType" | "activeLeaveList">;

export function LeaveBreakdownCard({ leaveByType, activeLeaveList }: Props) {
  const hasLeaves = activeLeaveList.length > 0;

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm">
      {/* ── Гарчиг ── */}
      <div className="flex items-center gap-3 border-b border-border px-6 py-4">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-500/10">
          <CalendarOff className="h-4.5 w-4.5 text-amber-500" />
        </div>
        <div>
          <h3 className="text-sm font-semibold text-foreground">Одоо чөлөөтэй ажилтнууд</h3>
          <p className="text-xs text-muted-foreground">Идэвхтэй чөлөөний бүртгэлтэй ажилтнуудын тойм</p>
        </div>
      </div>

      <div className="p-6 space-y-5">
        {/* ── Чөлөөний төрлийн задаргаа ── */}
        {leaveByType.length > 0 ? (
          <div className="flex flex-wrap gap-2">
            {leaveByType.map((item) => {
              const color = LEAVE_COLORS[item.leaveType] ?? DEFAULT_COLOR;
              return (
                <span
                  key={item.leaveType}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${color.pill}`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${color.dot}`} />
                  {item.label}
                  <span className="font-bold">{item.count}</span>
                </span>
              );
            })}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Одоогоор чөлөөтэй ажилтан байхгүй байна.</p>
        )}

        {/* ── Жагсаалт ── */}
        {hasLeaves && (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Ажилтан</th>
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Нэгж</th>
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Чөлөөний төрөл</th>
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Эхэлсэн</th>
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Дуусах</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {activeLeaveList.map((row) => {
                  const color = LEAVE_COLORS[row.leaveType] ?? DEFAULT_COLOR;
                  const label = LEAVE_TYPE_LABELS[row.leaveType as keyof typeof LEAVE_TYPE_LABELS] ?? row.leaveType;
                  return (
                    <tr key={row.userId} className="hover:bg-muted/40 transition-colors">
                      <td className="py-2.5 pr-4">
                        <Link
                          href={`/hr/${row.userId}`}
                          className="font-medium text-foreground hover:text-primary transition-colors"
                        >
                          {row.lastName} {row.firstName}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-4 text-muted-foreground">{row.unitName ?? "—"}</td>
                      <td className="py-2.5 pr-4">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${color.pill}`}>
                          <span className={`h-1.5 w-1.5 rounded-full ${color.dot}`} />
                          {label}
                        </span>
                      </td>
                      <td className="py-2.5 pr-4 text-muted-foreground tabular-nums">{formatDate(row.startDate)}</td>
                      <td className="py-2.5 text-muted-foreground tabular-nums">{formatDate(row.expectedEndDate)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
