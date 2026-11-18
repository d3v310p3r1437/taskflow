"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { confirmLeaveRecalc, type LeaveRecalcRow } from "@/server/actions/public-holidays";
import { formatDate } from "@/lib/utils/format";

/** LEAVE-003 / Q-57: approved leaves a holiday change moved — HR confirms each one. */
export function LeaveRecalcList({ rows }: { rows: LeaveRecalcRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [, startTransition] = useTransition();

  if (rows.length === 0) return null;

  function confirm(id: string) {
    setBusy(id);
    startTransition(async () => {
      const result = await confirmLeaveRecalc(id);
      if (result.ok) {
        toast.success("Амралтын огноо шинэчлэгдэж, ажилтанд мэдэгдлээ.");
        router.refresh();
      } else {
        toast.error(result.error);
      }
      setBusy(null);
    });
  }

  return (
    <section aria-labelledby="leave-recalc-title" className="rounded-xl border border-amber-300 bg-amber-50 p-5 dark:border-amber-700/60 dark:bg-amber-950/30">
      <h2 id="leave-recalc-title" className="flex items-center gap-2 text-sm font-semibold text-amber-900 dark:text-amber-200">
        <CalendarClock className="h-4 w-4" />
        Баярын өдөр өөрчлөгдсөнөөр дахин тооцох амралт ({rows.length})
      </h2>
      <p className="mt-1 text-xs text-amber-800/90 dark:text-amber-300/90">
        Батлагдсан амралтын огноо автоматаар өөрчлөгдөхгүй. Шалгаад баталгаажуулбал ажилтанд мэдэгдэл очно.
      </p>
      <ul className="mt-3 divide-y divide-amber-200 dark:divide-amber-800/60">
        {rows.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-2 text-sm">
            <div className="min-w-0">
              <p className="font-medium text-foreground">{r.employeeName}</p>
              <p className="text-xs text-muted-foreground">
                {formatDate(r.startDate)}-нээс ·{" "}
                {r.newEndDate
                  ? <>дуусах <s>{formatDate(r.endDate)}</s> → <b>{formatDate(r.newEndDate)}</b></>
                  : <>ажлын өдөр <s>{r.workDays}</s> → <b>{r.newWorkDays}</b></>}
              </p>
            </div>
            <button
              type="button"
              onClick={() => confirm(r.id)}
              disabled={busy !== null}
              className="flex items-center gap-1.5 rounded-lg bg-primary px-3 py-1.5 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {busy === r.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Баталгаажуулах
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
