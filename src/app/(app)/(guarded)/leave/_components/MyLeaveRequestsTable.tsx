"use client";
import { formatDate } from "@/lib/utils/format";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, X } from "lucide-react";
import { toast } from "sonner";
import { StatusBadge, EmptyState, DataCardField } from "@/components/shared";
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

// Not Intl "mn-MN": Node and the browser format it differently → hydration mismatch (RM-15).
function fmtDate(d: string) {
  return formatDate(d);
}

function renderStatusCell(row: LeaveRequestRow) {
  return (
    <div className="flex flex-col items-end gap-1 md:items-start">
      <StatusBadge
        variant={STATUS_VARIANT[row.status] ?? "neutral"}
        label={ANNUAL_LEAVE_STATUS_LABELS[row.status as keyof typeof ANNUAL_LEAVE_STATUS_LABELS] ?? row.status}
        dot
      />
      {row.earlyTerminated && row.status === "approved" && (
        <span className="inline-flex items-center rounded-md bg-warning-subtle px-1.5 py-0.5 text-[10px] font-medium text-warning-emphasis">
          Хэсэгчилэн цуцлагдсан
        </span>
      )}
    </div>
  );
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

  function renderCancelButton(row: LeaveRequestRow) {
    return (
      <button
        onClick={() => handleCancel(row.id)}
        disabled={cancelling === row.id}
        className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-destructive hover:text-danger-emphasis transition-colors disabled:opacity-50"
        title="Цуцлах"
      >
        <X className="h-3.5 w-3.5" />
        Цуцлах
      </button>
    );
  }

  return (
    <>
      {/* Mobile: карт хэлбэр (<md) */}
      <div className="flex flex-col gap-3 md:hidden">
        {rows.map((row) => (
          <div
            key={row.id}
            className="rounded-xl border border-border bg-card p-4"
            style={{ boxShadow: "var(--shadow-sm)" }}
          >
            <p className="font-semibold text-foreground">
              {fmtDate(row.startDate)} — {fmtDate(row.endDate)}
            </p>
            {row.earlyTerminated && row.originalEndDate && (
              <p className="text-xs text-muted-foreground mt-0.5">
                (анх: {fmtDate(row.originalEndDate)} хүртэл)
              </p>
            )}
            <div className="mt-3 border-t border-border pt-1">
              <DataCardField label="Ажлын өдөр">
                <span className="font-semibold text-foreground">{row.workDays} өдөр</span>
              </DataCardField>
              <DataCardField label="Шалтгаан">{row.reason ?? "—"}</DataCardField>
              <DataCardField label="Төлөв">{renderStatusCell(row)}</DataCardField>
              <DataCardField label="Тайлбар">{row.reviewNote ?? "—"}</DataCardField>
            </div>
            {row.status === "pending" && (
              <div className="mt-2 flex justify-end border-t border-border pt-2">
                {renderCancelButton(row)}
              </div>
            )}
          </div>
        ))}
      </div>

      {/* Table (md-с дээш) */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-border">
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
                    <div className="text-xs text-muted-foreground mt-0.5">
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
                <td className="px-4 py-3">{renderStatusCell(row)}</td>
                <td className="px-4 py-3 text-muted-foreground text-xs max-w-[180px] truncate">
                  {row.reviewNote ?? "—"}
                </td>
                <td className="px-4 py-3">
                  {row.status === "pending" && renderCancelButton(row)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
