"use client";

import { CalendarRange } from "lucide-react";
import { StatusBadge, EmptyState } from "@/components/shared";
import { ANNUAL_LEAVE_STATUS_LABELS } from "@/db/schema/annual-leave";
import type { LeaveRequestRow } from "@/server/actions/annual-leave";
import type { StatusVariant } from "@/components/shared";

const STATUS_VARIANT: Record<string, StatusVariant> = {
  pending:  "warning",
  approved: "success",
  rejected: "danger",
};

function fmtDate(d: string) {
  return new Date(d + "T00:00:00").toLocaleDateString("mn-MN", {
    year: "numeric", month: "2-digit", day: "2-digit",
  });
}

interface Props {
  rows: LeaveRequestRow[];
}

export function MyLeaveRequestsTable({ rows }: Props) {
  if (rows.length === 0) {
    return (
      <EmptyState
        icon={CalendarRange}
        title="Амралтын хүсэлт байхгүй"
        description="Та одоогоор ямар ч хүсэлт гаргаагүй байна."
      />
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-border">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/40">
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Огноо</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Ажлын өдөр</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Шалтгаан</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Төлөв</th>
            <th className="px-4 py-3 text-left font-medium text-muted-foreground">Тайлбар</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-muted/30 transition-colors">
              <td className="px-4 py-3 text-foreground whitespace-nowrap">
                {fmtDate(row.startDate)} — {fmtDate(row.endDate)}
              </td>
              <td className="px-4 py-3 text-foreground font-semibold">
                {row.workDays} өдөр
              </td>
              <td className="px-4 py-3 text-muted-foreground max-w-[200px] truncate">
                {row.reason ?? "—"}
              </td>
              <td className="px-4 py-3">
                <StatusBadge
                  variant={STATUS_VARIANT[row.status] ?? "neutral"}
                  label={ANNUAL_LEAVE_STATUS_LABELS[row.status as keyof typeof ANNUAL_LEAVE_STATUS_LABELS] ?? row.status}
                  dot
                />
              </td>
              <td className="px-4 py-3 text-muted-foreground text-xs max-w-[180px] truncate">
                {row.reviewNote ?? "—"}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
