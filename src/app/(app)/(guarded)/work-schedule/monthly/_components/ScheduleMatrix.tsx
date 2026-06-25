"use client";

import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { CellPopover } from "./CellPopover";
import { formatShortName } from "@/lib/utils/format-short-name";
import type {
  ScheduleMatrixData,
  ScheduleEntryCell,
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

function CellBadge({ entry }: { entry: ScheduleEntryCell | undefined }) {
  if (!entry) return null;
  if (entry.isDayOff) {
    return (
      <span className="rounded px-1 py-0.5 text-[10px] font-semibold bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300">
        АМ
      </span>
    );
  }
  if (entry.shiftTypeId) {
    const bg   = entry.shiftTypeColor ?? "#6b7280";
    // Strip "/" and trim before abbreviating so "24/7" → "24", not "24/"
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
  const leaveSetMap = useMemo(() => {
    const map: Record<string, Set<string>> = {};
    for (const [empId, dates] of Object.entries(data.leaves ?? {})) {
      map[empId] = new Set(dates);
    }
    return map;
  }, [data.leaves]);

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
    <div className="overflow-x-auto rounded-lg border">
      <table className="min-w-max border-collapse text-sm">
        {/* Header */}
        <thead>
          <tr className="border-b bg-muted/50">
            {/* Sticky employee column header */}
            <th
              className="sticky left-0 z-10 min-w-44 border-r bg-muted/50 px-3 py-2 text-left font-medium"
              rowSpan={2}
            >
              Ажилтан
            </th>
            {days.map(({ day, dateStr, wdLabel, isWeekend }) => {
              const isHoliday = holidaySet.has(dateStr);
              return (
                <th
                  key={day}
                  className={cn(
                    "w-10 min-w-[2.5rem] border-r px-0.5 py-1 text-center font-medium",
                    isHoliday
                      ? "bg-amber-100 dark:bg-amber-900/30"
                      : isWeekend
                        ? "bg-slate-100 dark:bg-slate-800/50"
                        : "bg-muted/50",
                  )}
                >
                  <div className="text-xs">{day}</div>
                  <div
                    className={cn(
                      "text-[10px]",
                      isHoliday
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
            <th className="sticky right-0 z-10 min-w-20 border-l bg-muted/50 px-2 py-2 text-center font-medium text-xs">
              Нийт
            </th>
          </tr>
        </thead>

        {/* Rows */}
        <tbody>
          {data.employees.map((emp, rowIdx) => {
            const { shiftCount, totalHours, nightHours } = rowSummary(emp.id, data.entries);
            return (
              <tr
                key={emp.id}
                className={cn("border-b", rowIdx % 2 === 1 && "bg-muted/20")}
              >
                {/* Sticky name cell */}
                <td
                  className={cn(
                    "sticky left-0 z-10 border-r px-3 py-1.5",
                    rowIdx % 2 === 1 ? "bg-muted/20" : "bg-background",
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

                {/* Day cells */}
                {days.map(({ day, dateStr, isWeekend }) => {
                  const isHoliday = holidaySet.has(dateStr);
                  const isOnLeave = leaveSetMap[emp.id]?.has(dateStr) ?? false;
                  const entry     = data.entries[emp.id]?.[dateStr];
                  const isPending = pending.has(`${emp.id}_${dateStr}`);

                  return (
                    <td
                      key={day}
                      className={cn(
                        "border-r p-0 text-center",
                        isOnLeave
                          ? "bg-green-50 dark:bg-green-900/10"
                          : isHoliday
                            ? "bg-amber-50 dark:bg-amber-900/10"
                            : isWeekend
                              ? "bg-slate-50 dark:bg-slate-800/20"
                              : undefined,
                      )}
                    >
                      {isOnLeave ? (
                        <div className="flex h-9 w-full items-center justify-center">
                          <span className="rounded px-1 py-0.5 text-[10px] font-semibold bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300">
                            АМ
                          </span>
                        </div>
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
                      )}
                    </td>
                  );
                })}

                {/* Row summary: shift count + total hours · night hours */}
                <td className="sticky right-0 z-10 border-l px-2 py-1.5 text-center bg-muted/30 text-xs whitespace-nowrap">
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
  );
}
