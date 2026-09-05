"use client";

import { useMemo, useRef, useLayoutEffect } from "react";
import { cn } from "@/lib/utils";
import { CellPopover } from "./CellPopover";
import { formatShortName } from "@/lib/utils/format-short-name";
import type {
  ScheduleMatrixData,
  ScheduleEntryCell,
  LeaveSpan,
} from "@/server/actions/monthly-schedule";

// Mongolian weekday abbreviations, index 0=Sun … 6=Sat
const WD = ["Ня", "Да", "Мя", "Лх", "Пү", "Ба", "Бя"];

interface ScheduleMatrixProps {
  data: ScheduleMatrixData;
  pending: Set<string>; // "employeeId_date" keys currently saving
  onCellSelect: (
    employeeId: string,
    date: string,
    shiftTypeId: string | null,
    isDayOff: boolean,
  ) => void;
  onCellClear: (employeeId: string, date: string) => void;
}

function buildDays(year: number, month: number, daysInMonth: number) {
  return Array.from({ length: daysInMonth }, (_, i) => {
    const day  = i + 1;
    const date = new Date(year, month - 1, day);
    const wd   = date.getDay(); // 0=Sun, 6=Sat
    return {
      day,
      dateStr: `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`,
      wdLabel: WD[wd],
      isWeekend: wd === 0 || wd === 6,
    };
  });
}

// Per-day leave rendering info for a single employee row
type DayLeaveInfo = {
  isLeave: true;
  skip: boolean;        // true = this day is interior of a merged span (don't render a <td>)
  isMerge: boolean;     // true = this is the start of a merged span
  colspan: number;
  label: string;
};

/**
 * Converts an employee's leave spans into a day-number → DayLeaveInfo map.
 * Spans > 3 visible days that don't touch the first 3 or last 3 days of the
 * month are merged (colSpan); shorter or boundary spans show individual АМ badges.
 */
function buildLeaveDayInfo(
  spans: LeaveSpan[],
  year: number,
  month: number,
  daysInMonth: number,
): Record<number, DayLeaveInfo> {
  const result: Record<number, DayLeaveInfo> = {};

  for (const span of spans) {
    // Determine visible start/end day within this month
    const spanStart = new Date(span.startDate + "T00:00:00");
    const spanEnd   = new Date(span.endDate   + "T00:00:00");

    const startDay = (spanStart.getFullYear() === year && spanStart.getMonth() + 1 === month)
      ? spanStart.getDate()
      : 1;
    const endDay = (spanEnd.getFullYear() === year && spanEnd.getMonth() + 1 === month)
      ? spanEnd.getDate()
      : daysInMonth;

    const visibleLen = endDay - startDay + 1;
    const isMerged   = visibleLen > 3;

    for (let d = startDay; d <= endDay; d++) {
      if (isMerged) {
        result[d] = d === startDay
          ? { isLeave: true, skip: false, isMerge: true,  colspan: visibleLen, label: span.label }
          : { isLeave: true, skip: true,  isMerge: false, colspan: 1,          label: span.label };
      } else {
        result[d] = { isLeave: true, skip: false, isMerge: false, colspan: 1, label: span.label };
      }
    }
  }

  return result;
}

function CellBadge({ entry }: { entry: ScheduleEntryCell | undefined }) {
  if (!entry) return null;
  if (entry.isDayOff) {
    return (
      <span className="rounded px-1 py-0.5 text-[10px] font-semibold bg-blue-200 text-blue-900 dark:bg-blue-900/40 dark:text-blue-300">
        АМ
      </span>
    );
  }
  if (entry.shiftTypeId) {
    const bg   = entry.shiftTypeColor ?? "#6b7280";
    const abbr = (entry.shiftTypeName ?? "?").replace(/\//g, "").trim().slice(0, 3) || "?";
    return (
      <span
        className="rounded px-1 py-0.5 text-[10px] font-semibold text-white"
        style={{ background: bg }}
        title={entry.shiftTypeName ?? ""}
      >
        {abbr}
      </span>
    );
  }
  return null;
}

function rowSummary(
  employeeId: string,
  entries: Record<string, Record<string, ScheduleEntryCell>>,
) {
  const emp = entries[employeeId] ?? {};
  let shiftCount = 0;
  let totalHours = 0;
  let nightHours = 0;
  for (const cell of Object.values(emp)) {
    if (cell.shiftTypeId && !cell.isDayOff) {
      shiftCount++;
      totalHours += cell.workHours ?? 0;
      nightHours += cell.nightHours;
    }
  }
  return {
    shiftCount,
    totalHours: Math.round(totalHours * 10) / 10,
    nightHours: Math.round(nightHours * 10) / 10,
  };
}

export function ScheduleMatrix({
  data,
  pending,
  onCellSelect,
  onCellClear,
}: ScheduleMatrixProps) {
  const days       = buildDays(data.year, data.month, data.daysInMonth);
  const holidaySet = new Set(data.holidays);

  // Өнөөдрийн өдөр — dateStr-ээр харьцуулна (он/сар автоматаар таарна).
  const now      = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  // Pre-compute leave day info per employee
  const leaveInfoMap = useMemo(() => {
    const map: Record<string, Record<number, DayLeaveInfo>> = {};
    for (const [empId, spans] of Object.entries(data.leaves ?? {})) {
      map[empId] = buildLeaveDayInfo(spans, data.year, data.month, data.daysInMonth);
    }
    return map;
  }, [data.leaves, data.year, data.month, data.daysInMonth]);

  // Mobile карт бүрийн бие даасан өдрийн тууз — өнөөдрийг туузны эхэнд
  // автоматаар гүйлгэж харуулна (зөвхөн харагдаж буй сар өнөөдрийг агуулж байвал).
  const stripRefs = useRef<Map<string, HTMLDivElement>>(new Map());
  useLayoutEffect(() => {
    for (const container of stripRefs.current.values()) {
      const todayEl = container.querySelector<HTMLElement>("[data-today]");
      if (todayEl) container.scrollLeft = todayEl.offsetLeft;
    }
  }, [data.year, data.month, data.employees]);

  if (data.employees.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 text-center text-muted-foreground">
        <p className="text-sm">Ээлжийн (is_rotating) ажилтан олдсонгүй.</p>
        <p className="mt-1 text-xs">
          Цагийн төрлийн тохиргоонд ажилтан болон албан тушаалд ээлжийн цаг оноож, дахин үзнэ үү.
        </p>
      </div>
    );
  }

  return (
    <>
    {/* ── Mobile (<md): ажилтан тус бүр карт, дор нь тухайн хүний бүх өдрийг
        бие даан хэвтээ гүйлгэдэг тууз. 2 sticky багана (Ажилтан/Нийт)-ийн
        хооронд ганцхан өдөр багтдаг байсан хуучин table squeeze-ийг арилгана —
        Нийт нь картын толгойд байнга харагдана, зөвхөн өдрийн тууз гүйлгэнэ. */}
    <div className="flex flex-col gap-3 md:hidden">
      {data.employees.map((emp) => {
        const { shiftCount, totalHours, nightHours } = rowSummary(emp.id, data.entries);
        const leaveDays = leaveInfoMap[emp.id] ?? {};

        const bodyCells: React.ReactNode[] = [];
        for (const { day, dateStr, isWeekend } of days) {
          const leaveInfo = leaveDays[day];
          if (leaveInfo?.skip) continue;

          const isHoliday = holidaySet.has(dateStr);
          const isToday   = dateStr === todayStr;
          const isPending = pending.has(`${emp.id}_${dateStr}`);
          const entry     = data.entries[emp.id]?.[dateStr];
          const colSpan   = leaveInfo?.isLeave ? leaveInfo.colspan : 1;

          bodyCells.push(
            <div
              key={day}
              style={{ gridRow: 2, gridColumn: colSpan > 1 ? `span ${colSpan}` : undefined }}
              className={cn(
                "flex h-9 items-center justify-center overflow-hidden",
                leaveInfo?.isLeave
                  ? "bg-green-200 dark:bg-green-900/60"
                  : isToday
                    ? "bg-primary/5"
                    : isHoliday
                      ? "bg-amber-50 dark:bg-amber-900/10"
                      : isWeekend
                        ? "bg-slate-50 dark:bg-slate-800/20"
                        : undefined,
              )}
            >
              {leaveInfo?.isLeave ? (
                leaveInfo.isMerge ? (
                  <span className="truncate px-1.5 text-[10px] font-semibold text-green-800 dark:text-green-200">
                    {leaveInfo.label}
                  </span>
                ) : (
                  <span className="rounded px-1 py-0.5 text-[10px] font-semibold text-green-800 dark:text-green-200">
                    АМ
                  </span>
                )
              ) : (
                <CellPopover
                  entry={entry}
                  shiftTypes={data.shiftTypes}
                  disabled={isPending}
                  onSelect={(stId, isDayOff) => onCellSelect(emp.id, dateStr, stId, isDayOff)}
                  onClear={() => onCellClear(emp.id, dateStr)}
                >
                  <button
                    type="button"
                    className={cn(
                      "flex h-9 w-9 items-center justify-center transition-colors",
                      isPending ? "cursor-wait opacity-50" : "cursor-pointer hover:bg-accent/60",
                    )}
                    disabled={isPending}
                  >
                    <CellBadge entry={entry} />
                  </button>
                </CellPopover>
              )}
            </div>,
          );
        }

        return (
          <div
            key={emp.id}
            className="rounded-xl border border-border bg-card p-4"
            style={{ boxShadow: "var(--shadow-sm)" }}
          >
            {/* Нэр + сарын нийлбэр — гүйлгэхгүйгээр байнга харагдана */}
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold leading-tight text-foreground">
                  {formatShortName(emp.lastName, emp.firstName)}
                </p>
                {emp.positionName && (
                  <p className="truncate text-[11px] text-muted-foreground">{emp.positionName}</p>
                )}
              </div>
              <div className="shrink-0 text-right text-xs whitespace-nowrap">
                <div className="font-semibold text-foreground">{shiftCount}ш</div>
                <div className="text-muted-foreground">
                  {totalHours}ц
                  {nightHours > 0 && (
                    <span className="text-amber-600 dark:text-amber-400">{" · "}{nightHours}ц</span>
                  )}
                </div>
              </div>
            </div>

            {/* Өдрийн тууз — энэ ажилтны хувьд бие даан хэвтээ гүйлгэнэ,
                өнөөдрийг эхэнд харуулахаар автоматаар scroll хийнэ */}
            <div
              ref={(el) => {
                if (el) stripRefs.current.set(emp.id, el);
                else stripRefs.current.delete(emp.id);
              }}
              className="relative mt-3 -mx-1 overflow-x-auto px-1 pb-0.5"
            >
              <div
                className="grid gap-x-0.5"
                style={{ gridTemplateColumns: `repeat(${data.daysInMonth}, 2.5rem)` }}
              >
                {days.map(({ day, dateStr, wdLabel, isWeekend }) => {
                  const isHoliday = holidaySet.has(dateStr);
                  const isToday   = dateStr === todayStr;
                  return (
                    <div
                      key={`h-${day}`}
                      data-today={isToday || undefined}
                      style={{ gridRow: 1, gridColumn: day }}
                      className={cn(
                        "flex flex-col items-center pb-0.5",
                        isToday
                          ? "font-bold text-primary"
                          : isHoliday
                            ? "text-amber-600 dark:text-amber-400"
                            : isWeekend
                              ? "text-slate-500"
                              : "text-muted-foreground",
                      )}
                    >
                      <span className="text-[10px]">{day}</span>
                      <span className="text-[8px]">{wdLabel}</span>
                    </div>
                  );
                })}
                {bodyCells}
              </div>
            </div>
          </div>
        );
      })}
    </div>

    {/* ── Desktop/tablet (md+): бүтэн матриц хүснэгт, sticky нэр/нийт багана ── */}
    <div className="hidden overflow-x-auto rounded-lg border md:block">
      <table className="min-w-max border-collapse text-sm">
        {/* Header */}
        <thead>
          <tr className="border-b bg-muted/50">
            <th className="sticky left-0 z-10 min-w-44 border-r bg-muted px-3 py-2 text-left font-medium">
              Ажилтан
            </th>
            {days.map(({ day, dateStr, wdLabel, isWeekend }) => {
              const isHoliday = holidaySet.has(dateStr);
              const isToday   = dateStr === todayStr;
              return (
                <th
                  key={day}
                  title={isToday ? "Өнөөдөр" : undefined}
                  className={cn(
                    "w-10 min-w-[2.5rem] px-0.5 py-1 text-center font-medium",
                    isToday
                      ? "border-x-2 border-primary bg-primary/10"
                      : cn(
                          "border-r",
                          isHoliday
                            ? "bg-amber-100 dark:bg-amber-900/30"
                            : isWeekend
                              ? "bg-slate-100 dark:bg-slate-800/50"
                              : "bg-muted/50",
                        ),
                  )}
                >
                  <div className={cn("text-xs", isToday && "font-bold text-primary")}>{day}</div>
                  <div
                    className={cn(
                      "text-[10px]",
                      isToday
                        ? "text-primary/70"
                        : isHoliday
                          ? "text-amber-600 dark:text-amber-400"
                          : isWeekend
                            ? "text-slate-500"
                            : "text-muted-foreground",
                    )}
                  >
                    {wdLabel}
                  </div>
                </th>
              );
            })}
            <th className="sticky right-0 z-10 min-w-20 border-l bg-muted px-2 py-2 text-center font-medium text-xs">
              Нийт
            </th>
          </tr>
        </thead>

        {/* Rows */}
        <tbody>
          {data.employees.map((emp, rowIdx) => {
            const { shiftCount, totalHours, nightHours } = rowSummary(emp.id, data.entries);
            const leaveDays = leaveInfoMap[emp.id] ?? {};

            // Build cells using a for-loop so we can skip interior merged cells
            const cells: React.ReactNode[] = [];
            for (const { day, dateStr, isWeekend } of days) {
              const leaveInfo = leaveDays[day];

              // Skip interior days of a merged leave span
              if (leaveInfo?.skip) continue;

              const isHoliday = holidaySet.has(dateStr);
              const isToday   = dateStr === todayStr;
              const isPending = pending.has(`${emp.id}_${dateStr}`);
              const entry     = data.entries[emp.id]?.[dateStr];

              if (leaveInfo?.isLeave) {
                cells.push(
                  <td
                    key={day}
                    colSpan={leaveInfo.colspan}
                    className={cn(
                      "p-0 text-center bg-green-200 dark:bg-green-900/60",
                      isToday && leaveInfo.colspan === 1
                        ? "border-x-2 border-primary"
                        : "border-r",
                    )}
                  >
                    <div className="flex h-9 w-full items-center justify-center overflow-hidden px-0.5">
                      {leaveInfo.isMerge ? (
                        <span className="truncate rounded px-1.5 py-0.5 text-[10px] font-semibold text-green-800 dark:text-green-200">
                          {leaveInfo.label}
                        </span>
                      ) : (
                        <span className="rounded px-1 py-0.5 text-[10px] font-semibold text-green-800 dark:text-green-200">
                          АМ
                        </span>
                      )}
                    </div>
                  </td>,
                );
              } else {
                cells.push(
                  <td
                    key={day}
                    className={cn(
                      "p-0 text-center",
                      isToday
                        ? "border-x-2 border-primary bg-primary/5"
                        : cn(
                            "border-r",
                            isHoliday
                              ? "bg-amber-50 dark:bg-amber-900/10"
                              : isWeekend
                                ? "bg-slate-50 dark:bg-slate-800/20"
                                : undefined,
                          ),
                    )}
                  >
                    <CellPopover
                      entry={entry}
                      shiftTypes={data.shiftTypes}
                      disabled={isPending}
                      onSelect={(stId, isDayOff) => onCellSelect(emp.id, dateStr, stId, isDayOff)}
                      onClear={() => onCellClear(emp.id, dateStr)}
                    >
                      <button
                        type="button"
                        className={cn(
                          "flex h-9 w-full items-center justify-center transition-colors",
                          isPending
                            ? "cursor-wait opacity-50"
                            : "cursor-pointer hover:bg-accent/60",
                        )}
                        disabled={isPending}
                      >
                        <CellBadge entry={entry} />
                      </button>
                    </CellPopover>
                  </td>,
                );
              }
            }

            return (
              <tr
                key={emp.id}
                className={cn("border-b", rowIdx % 2 === 1 && "bg-muted/20")}
              >
                {/* Sticky name cell */}
                <td
                  className={cn(
                    "sticky left-0 z-10 border-r px-3 py-1.5",
                    rowIdx % 2 === 1 ? "bg-card" : "bg-background",
                  )}
                >
                  <div className="font-medium leading-tight">
                    {formatShortName(emp.lastName, emp.firstName)}
                  </div>
                  {emp.positionName && (
                    <div className="text-[10px] text-muted-foreground leading-tight truncate max-w-40">
                      {emp.positionName}
                    </div>
                  )}
                </td>

                {cells}

                {/* Row summary */}
                <td className="sticky right-0 z-10 border-l px-2 py-1.5 text-center bg-muted text-xs whitespace-nowrap">
                  <div className="font-semibold">{shiftCount}ш</div>
                  <div className="text-muted-foreground">
                    {totalHours}ц
                    {nightHours > 0 && (
                      <span className="text-amber-600 dark:text-amber-400">
                        {" · "}{nightHours}ц
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
    </>
  );
}
