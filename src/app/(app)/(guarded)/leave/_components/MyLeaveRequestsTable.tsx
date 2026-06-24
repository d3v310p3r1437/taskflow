"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, X } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge, EmptyState } from "@/components/shared";
import { ANNUAL_LEAVE_STATUS_LABELS } from "@/db/schema/annual-leave";
import { cancelLeaveRequest } from "@/server/actions/annual-leave";
import type { LeaveRequestRow } from "@/server/actions/annual-leave";
import type { StatusVariant } from "@/components/shared";

const STATUS_VARIANT: Record<string, StatusVariant> = {
  pending:   "warning",
  approved:  "success",
  rejected:  "danger",
  cancelled: "neutral",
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
  const router = useRouter();
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  function handleCancel(id: string) {
    if (!confirm("Энэ амралтын хүсэлтийг цуцлах уу?")) return;
    setCancelling(id);
    startTransition(async () => {
      try {
        const result = await cancelLeaveRequest(id);
        if (!result.ok) {
          toast.error(result.error);
        } else {
          toast.success("Хүсэлт цуцлагдлаа.");
          router.refresh();
        }
      } finally {
        setCancelling(null);
      }
    });
  }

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
            <th className="px-4 py-3" />
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((row) => (
            <tr key={row.id} className="hover:bg-muted/30 transition-colors">
              <td className="px-4 py-3 text-foreground whitespace-nowrap">
                {fmtDate(row.startDate)} — {fmtDate(row.endDate)}
                {row.earlyTerminated && row.originalEndDate && (
                  <div className="text-xs text-muted-foreground/70 mt-0.5">
                    (анх: {fmtDate(row.originalEndDate)} хүртэл)
                  </div>
                )}
              </td>
              <td className="px-4 py-3 text-foreground font-semibold">
                {row.workDays} өдөр
              </td>
              <td className="px-4 py-3 text-muted-foreground max-w-[200px] truncate">
                {row.reason ?? "—"}
              </td>
              <td className="px-4 py-3">
                <div className="flex flex-col gap-1">
                  <StatusBadge
                    variant={STATUS_VARIANT[row.status] ?? "neutral"}
                    label={ANNUAL_LEAVE_STATUS_LABELS[row.status as keyof typeof ANNUAL_LEAVE_STATUS_LABELS] ?? row.status}
                    dot
                  />
                  {row.earlyTerminated && row.status === "approved" && (
                    <span className="inline-flex items-center rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                      Хэсэгчилэн цуцлагдсан
                    </span>
                  )}
                </div>
              </td>
              <td className="px-4 py-3 text-muted-foreground text-xs max-w-[180px] truncate">
                {row.reviewNote ?? "—"}
              </td>
              <td className="px-4 py-3">
                {row.status === "pending" && (
                  <button
                    onClick={() => handleCancel(row.id)}
                    disabled={cancelling === row.id}
                    className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-destructive hover:text-destructive transition-colors disabled:opacity-50"
                    title="Цуцлах"
                  >
                    <X className="h-3.5 w-3.5" />
                    Цуцлах
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
