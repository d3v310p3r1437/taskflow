"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { addMonths } from "@/lib/attendance/dates";
import { DAY_CODES, DAY_CELL_CLASSES, TIMESHEET_LEGEND } from "@/lib/attendance/timesheet";
import { DAY_STATUS_LABELS } from "@/lib/attendance/labels";
import type { Timesheet } from "@/lib/attendance/timesheet-load";
import { cn } from "@/lib/utils";

const selectClass = "h-9 rounded-md border border-input bg-background px-2 text-sm";

export function TimesheetClient({ sheet, unitId }: { sheet: Timesheet; unitId: string }) {
  const router = useRouter();
  const { month } = sheet;
  const qs = (m: string, u: string) => `?month=${m}${u ? `&unit=${u}` : ""}`;
  const exportHref = `/api/attendance/export${qs(month, unitId)}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <Link href={qs(addMonths(month, -1), unitId)} aria-label="Өмнөх сар" className="rounded-md border border-border p-2 hover:bg-muted">
            <ChevronLeft className="h-4 w-4" />
          </Link>
          <input
            type="month" aria-label="Сар" value={month} className={selectClass} data-testid="timesheet-month"
            onChange={(e) => e.target.value && router.push(qs(e.target.value, unitId))}
          />
          <Link href={qs(addMonths(month, 1), unitId)} aria-label="Дараах сар" className="rounded-md border border-border p-2 hover:bg-muted">
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
        <select aria-label="Нэгж" className={selectClass} value={unitId} onChange={(e) => router.push(qs(month, e.target.value))}>
          <option value="">Бүх нэгж</option>
          {sheet.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
        </select>
        <a href={exportHref} download data-testid="timesheet-export"
          className="ml-auto inline-flex h-9 items-center gap-2 rounded-md border border-border px-3 text-sm font-medium hover:bg-muted">
          <Download className="h-4 w-4" /> Excel татах
        </a>
      </div>

      {sheet.rows.length === 0 ? (
        <EmptyState title="Ажилтан олдсонгүй" description="Сонгосон нэгж, хүрээнд харуулах ажилтан байхгүй байна." />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-card">
          <table className="w-full border-collapse text-xs" data-testid="timesheet-table">
            <thead>
              <tr className="bg-muted/50 text-muted-foreground">
                <th scope="col" className="sticky left-0 z-10 min-w-44 bg-muted px-3 py-2 text-left font-medium">Ажилтан</th>
                {sheet.dates.map((d) => (
                  <th key={d} scope="col" className="min-w-7 px-1 py-2 text-center font-medium">{Number(d.slice(8))}</th>
                ))}
                <th scope="col" className="px-2 py-2 text-center font-medium">Ажлын өдөр</th>
                <th scope="col" className="px-2 py-2 text-center font-medium">Ирсэн</th>
                <th scope="col" className="px-2 py-2 text-center font-medium">Хоцорсон</th>
                <th scope="col" className="px-2 py-2 text-center font-medium">Хоцролт (мин)</th>
                <th scope="col" className="px-2 py-2 text-center font-medium">Тасалсан</th>
                <th scope="col" className="px-2 py-2 text-center font-medium">Чөлөө</th>
                <th scope="col" className="px-2 py-2 text-center font-medium">Томилолт</th>
                <th scope="col" className="px-2 py-2 text-center font-medium">Ажилласан (ц)</th>
                <th scope="col" className="px-2 py-2 text-center font-medium">Илүү (ц)</th>
              </tr>
            </thead>
            <tbody>
              {sheet.rows.map((r) => (
                <tr key={r.userId} className="border-t border-border" data-testid="timesheet-row">
                  <th scope="row" className="sticky left-0 z-10 bg-card px-3 py-1.5 text-left font-normal">
                    <Link href={`/attendance/report/${r.userId}?month=${month}`} className="font-medium text-primary hover:underline">{r.name}</Link>
                    {r.unit && <span className="block text-[11px] text-muted-foreground">{r.unit}</span>}
                  </th>
                  {sheet.dates.map((d, i) => {
                    const day = r.days[i];
                    return (
                      <td key={d} className="p-0.5 text-center">
                        {day ? (
                          <span
                            title={`${d} — ${DAY_STATUS_LABELS[day.status]}`}
                            className={cn("inline-flex h-6 min-w-6 items-center justify-center rounded px-0.5 font-medium", DAY_CELL_CLASSES[day.status])}
                          >{DAY_CODES[day.status]}</span>
                        ) : null}
                      </td>
                    );
                  })}
                  <td className="px-2 text-center">{r.totals.workDays}</td>
                  <td className="px-2 text-center">{r.totals.present}</td>
                  <td className="px-2 text-center">{r.totals.lateCount}</td>
                  <td className="px-2 text-center">{r.totals.lateMin}</td>
                  <td className="px-2 text-center">{r.totals.absent}</td>
                  <td className="px-2 text-center">{r.totals.leave}</td>
                  <td className="px-2 text-center">{r.totals.trip}</td>
                  <td className="px-2 text-center">{r.totals.workedHours}</td>
                  <td className="px-2 text-center">{r.totals.overtimeHours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Тэмдэглэгээ">
        {TIMESHEET_LEGEND.map((l) => (
          <li key={l.code}><strong className="text-foreground">{l.code}</strong> — {l.label}</li>
        ))}
      </ul>
    </div>
  );
}
