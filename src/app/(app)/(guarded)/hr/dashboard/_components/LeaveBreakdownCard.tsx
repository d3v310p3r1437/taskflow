import { CalendarOff } from "lucide-react";
import Link from "next/link";
import { LEAVE_TYPE_LABELS } from "@/db/schema";
import { StatusBadge, type StatusVariant } from "@/components/shared/StatusBadge";
import type { HrDashboardData } from "@/server/actions/hr-dashboard";

const LEAVE_VARIANT: Record<string, StatusVariant> = {
  maternity:   "pink",
  childcare:   "purple",
  unpaid_long: "warning",
  training:    "info",
  medical:     "danger",
};

// Summary pill colors — must match StatusBadge palette exactly
const LEAVE_PILL: Record<string, string> = {
  maternity:   "bg-pink-200   text-pink-900   dark:bg-pink-900/50   dark:text-pink-300",
  childcare:   "bg-violet-200 text-violet-900 dark:bg-violet-900/50 dark:text-violet-300",
  unpaid_long: "bg-amber-200  text-amber-900  dark:bg-amber-900/50  dark:text-amber-300",
  training:    "bg-sky-200    text-sky-900    dark:bg-sky-900/50    dark:text-sky-300",
  medical:     "bg-red-200    text-red-900    dark:bg-red-900/50    dark:text-red-300",
};
const LEAVE_DOT: Record<string, string> = {
  maternity:   "bg-pink-600",
  childcare:   "bg-violet-500",
  unpaid_long: "bg-amber-500",
  training:    "bg-sky-500",
  medical:     "bg-red-500",
};
const DEFAULT_PILL = "bg-slate-200 text-slate-700 dark:bg-slate-800 dark:text-slate-300";
const DEFAULT_DOT  = "bg-slate-500";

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
            {leaveByType.map((item) => (
              <span
                key={item.leaveType}
                className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium ${LEAVE_PILL[item.leaveType] ?? DEFAULT_PILL}`}
              >
                <span className={`h-1.5 w-1.5 rounded-full ${LEAVE_DOT[item.leaveType] ?? DEFAULT_DOT}`} />
                {item.label}
                <span className="font-bold">{item.count}</span>
              </span>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Одоогоор чөлөөтэй ажилтан байхгүй байна.</p>
        )}

        {/* ── Жагсаалт ── */}
        {hasLeaves && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-sm">
              <thead>
                <tr className="border-b border-border">
                  <th className="sticky left-0 z-10 bg-card pb-2 pr-4 text-left text-xs font-medium text-muted-foreground">Ажилтан</th>
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Нэгж</th>
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Чөлөөний төрөл</th>
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Эхэлсэн</th>
                  <th className="pb-2 text-left text-xs font-medium text-muted-foreground">Дуусах</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {activeLeaveList.map((row) => {
                  const label = LEAVE_TYPE_LABELS[row.leaveType as keyof typeof LEAVE_TYPE_LABELS] ?? row.leaveType;
                  return (
                    <tr key={row.userId} className="hover:bg-muted/40 transition-colors">
                      <td className="sticky left-0 z-10 bg-card py-2.5 pr-4">
                        <Link
                          href={`/hr/${row.userId}`}
                          className="font-medium text-foreground hover:text-primary transition-colors"
                        >
                          {row.lastName} {row.firstName}
                        </Link>
                      </td>
                      <td className="py-2.5 pr-4 text-muted-foreground">{row.unitName ?? "—"}</td>
                      <td className="py-2.5 pr-4">
                        <StatusBadge
                          variant={LEAVE_VARIANT[row.leaveType] ?? "neutral"}
                          label={label}
                          dot
                        />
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
