"use client";

import { useMemo } from "react";
import { LEAVE_TYPE_LABELS } from "@/db/schema/employee-employment";
import type { LeaveCalendarEntry } from "@/server/actions/annual-leave";

interface Props {
  entries:     LeaveCalendarEntry[];
  year:        number;
  month:       number;
  orgHolidays: string[];
}

function pad(n: number) { return String(n).padStart(2, "0"); }

function isoToDate(iso: string): Date {
  return new Date(iso + "T00:00:00");
}

const MN_WEEKDAYS = ["Да", "Мя", "Лх", "Пү", "Ба", "Бя", "Ня"];

// Fixed holidays MM-DD
const FIXED_HOLIDAYS = new Set([
  "01-01","01-02","03-08","06-01","07-11","07-12","07-13","07-14","11-26","12-31",
]);
const TSAGAAN_SAR: Record<number, string[]> = {
  2024: ["2024-02-10","2024-02-11","2024-02-12"],
  2025: ["2025-01-29","2025-01-30","2025-01-31"],
  2026: ["2026-02-17","2026-02-18","2026-02-19"],
  2027: ["2027-02-07","2027-02-08","2027-02-09"],
  2028: ["2028-01-27","2028-01-28","2028-01-29"],
};

function isHoliday(year: number, month: number, day: number, orgHolidaySet: Set<string>): boolean {
  const mmdd = `${pad(month)}-${pad(day)}`;
  if (FIXED_HOLIDAYS.has(mmdd)) return true;
  const iso = `${year}-${mmdd}`;
  return (TSAGAAN_SAR[year] ?? []).includes(iso) || orgHolidaySet.has(iso);
}

export function LeaveTimeline({ entries, year, month, orgHolidays }: Props) {
  const lastDay       = new Date(year, month, 0).getDate();
  const days          = Array.from({ length: lastDay }, (_, i) => i + 1);
  const orgHolidaySet = useMemo(() => new Set(orgHolidays), [orgHolidays]);

  // Өнөөдрийн өдөр — зөвхөн харагдаж буй он/сар нь өнөөдрийнхтэй таарвал.
  const now      = new Date();
  const todayDay = now.getFullYear() === year && now.getMonth() + 1 === month
    ? now.getDate()
    : null;

  // Group entries by employee (userId). entries нь серверээс orgPeopleOrderBy-ээр
  // эрэмбэлэгдсэн ирдэг тул Map insertion order-ыг хадгалахад л хангалттай.
  const employees = useMemo(() => {
    const map = new Map<string, { name: string; unitName: string | null; entries: LeaveCalendarEntry[] }>();
    for (const e of entries) {
      const key  = e.userId;
      const name = `${e.lastName.charAt(0)}.${e.firstName}`;
      if (!map.has(key)) map.set(key, { name, unitName: e.unitName, entries: [] });
      map.get(key)!.entries.push(e);
    }
    return [...map.values()];
  }, [entries]);

  // Count how many employees are on leave per day (for overlap detection)
  const overlapCount = useMemo(() => {
    const counts: number[] = Array(lastDay + 1).fill(0);
    for (const emp of employees) {
      const activeDays = new Set<number>();
      for (const e of emp.entries) {
        const sDate = isoToDate(e.startDate);
        const eDate = isoToDate(e.endDate);
        for (let d = 1; d <= lastDay; d++) {
          const cur = new Date(year, month - 1, d);
          if (cur >= sDate && cur <= eDate && !activeDays.has(d)) {
            activeDays.add(d);
          }
        }
      }
      for (const d of activeDays) counts[d]++;
    }
    return counts;
  }, [employees, year, month, lastDay]);

  if (employees.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-muted-foreground gap-2">
        <p className="text-sm">Энэ сард амралттай ажилтан байхгүй байна.</p>
      </div>
    );
  }

  const COL_NAME_W = 160;
  const COL_DAY_W  = 32;

  return (
    <>
    <p className="mb-2 text-[11px] text-muted-foreground md:hidden">← Хүснэгтийг хажуу тийш гүйлгэнэ үү</p>
    <div className="overflow-auto rounded-xl border border-border">
      <table className="border-collapse" style={{ minWidth: COL_NAME_W + lastDay * COL_DAY_W }}>
        {/* Day header */}
        <thead>
          <tr className="bg-muted/40 border-b border-border">
            <th
              className="sticky left-0 z-10 bg-muted px-3 py-2 text-left text-xs font-medium text-muted-foreground border-r border-border whitespace-nowrap"
              style={{ minWidth: COL_NAME_W }}
            >
              Ажилтан
            </th>
            {days.map((d) => {
              const dow     = new Date(year, month - 1, d).getDay();
              const isWe    = dow === 0 || dow === 6;
              const isH     = isHoliday(year, month, d, orgHolidaySet);
              const over    = overlapCount[d] >= 2;
              const isToday = d === todayDay;
              return (
                <th
                  key={d}
                  className={`py-1 text-center ${isToday ? "border-x-2 border-primary bg-primary/10" : `border-r border-border last:border-r-0 ${isWe || isH ? "bg-muted/60" : ""}`}`}
                  style={{ width: COL_DAY_W, minWidth: COL_DAY_W }}
                  title={isToday ? "Өнөөдөр" : undefined}
                >
                  <div className={`text-[10px] font-medium leading-none ${isToday ? "text-primary font-bold" : isWe || isH ? "text-muted-foreground/60" : "text-muted-foreground"}`}>{d}</div>
                  <div className={`text-[9px] leading-none mt-0.5 ${isToday ? "text-primary/70" : isWe || isH ? "text-muted-foreground/40" : "text-muted-foreground/60"}`}>
                    {MN_WEEKDAYS[(dow + 6) % 7]}
                  </div>
                  {over && (
                    <div className="mx-auto mt-0.5 h-1 w-1 rounded-full bg-amber-500" title="Давхцал" />
                  )}
                </th>
              );
            })}
          </tr>
        </thead>

        {/* Employee rows */}
        <tbody className="divide-y divide-border">
          {employees.map((emp, ei) => (
            <tr key={ei} className="hover:bg-muted/20 transition-colors">
              {/* Name cell */}
              <td
                className="sticky left-0 z-10 bg-card border-r border-border px-3 py-2 whitespace-nowrap"
                style={{ minWidth: COL_NAME_W }}
              >
                <div className="text-sm font-medium text-foreground">{emp.name}</div>
                {emp.unitName && (
                  <div className="text-[10px] text-muted-foreground truncate max-w-[140px]">{emp.unitName}</div>
                )}
              </td>

              {/* Day cells */}
              {days.map((d) => {
                const cur     = new Date(year, month - 1, d);
                const dow     = cur.getDay();
                const isWe    = dow === 0 || dow === 6;
                const isH     = isHoliday(year, month, d, orgHolidaySet);
                const isToday = d === todayDay;

                // Find which entry covers this day
                const covering = emp.entries.find(e => {
                  const sDate = isoToDate(e.startDate);
                  const eDate = isoToDate(e.endDate);
                  return cur >= sDate && cur <= eDate;
                });

                if (covering) {
                  const isAnnual      = covering.source === "annual";
                  const isStart       = isoToDate(covering.startDate).getDate() === d && isoToDate(covering.startDate).getMonth() + 1 === month;
                  const isEnd         = isoToDate(covering.endDate).getDate() === d && isoToDate(covering.endDate).getMonth() + 1 === month;
                  const startedBefore = isoToDate(covering.startDate) < new Date(year, month - 1, 1);
                  const endsAfter     = isoToDate(covering.endDate) > new Date(year, month, 0);
                  const label         = isAnnual
                    ? "Ээлжийн амралт"
                    : (LEAVE_TYPE_LABELS[covering.leaveType as keyof typeof LEAVE_TYPE_LABELS] ?? covering.leaveType ?? "Чөлөө");
                  const fullTitle     = [
                    label,
                    startedBefore ? "← өмнөх сараас үргэлжилж байна" : null,
                    endsAfter     ? "→ дараагийн сарт үргэлжилнэ"     : null,
                  ].filter(Boolean).join(" · ");

                  return (
                    <td
                      key={d}
                      className={`relative p-0 ${isToday ? "border-x-2 border-primary" : "border-r border-border last:border-r-0"} ${!isToday && (isWe || isH) ? "bg-muted/30" : ""}`}
                      style={{ width: COL_DAY_W }}
                      title={fullTitle}
                    >
                      <div
                        className={`relative h-7 w-full ${isH ? "bg-rose-200/60 dark:bg-rose-800/30" : isAnnual ? "bg-primary/20" : "bg-amber-500/20"} ${isStart ? "rounded-l-sm" : ""} ${isEnd ? "rounded-r-sm" : ""}`}
                      >
                        {startedBefore && d === 1 && (
                          <span className="absolute left-0.5 top-1/2 -translate-y-1/2 text-[9px] leading-none text-primary/70 select-none">◀</span>
                        )}
                        {endsAfter && d === lastDay && (
                          <span className="absolute right-0.5 top-1/2 -translate-y-1/2 text-[9px] leading-none text-primary/70 select-none">▶</span>
                        )}
                      </div>
                    </td>
                  );
                }

                return (
                  <td
                    key={d}
                    className={`${isToday ? "border-x-2 border-primary bg-primary/5" : `border-r border-border last:border-r-0 ${isWe || isH ? "bg-muted/30" : ""}`}`}
                    style={{ width: COL_DAY_W, height: 28 }}
                  />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>

      {/* Legend */}
      <div className="flex items-center gap-4 px-4 py-2 border-t border-border bg-muted/20 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-5 rounded-sm bg-primary/30 inline-block" />
          Ээлжийн амралт
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-5 rounded-sm bg-amber-500/30 inline-block" />
          Чөлөө / тусгай амралт
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-2 w-2 rounded-full bg-amber-500 inline-block" />
          Давхцал (2+ ажилтан)
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-5 rounded-sm bg-muted/60 inline-block" />
          Амралт/баяр
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3 w-5 rounded-sm bg-rose-200/60 dark:bg-rose-800/30 inline-block" />
          Баяр (тоологдохгүй)
        </span>
      </div>
    </div>
    </>
  );
}
