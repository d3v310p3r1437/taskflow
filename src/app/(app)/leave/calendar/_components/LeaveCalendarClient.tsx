"use client";

import { useState, useTransition, useMemo } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { LeaveTimeline } from "./LeaveTimeline";
import { getLeaveCalendarData } from "@/server/actions/annual-leave";
import type { LeaveCalendarEntry, CalendarUnitOption } from "@/server/actions/annual-leave";

const MN_MONTHS = [
  "1-р сар","2-р сар","3-р сар","4-р сар","5-р сар","6-р сар",
  "7-р сар","8-р сар","9-р сар","10-р сар","11-р сар","12-р сар",
];

interface Props {
  initialEntries: LeaveCalendarEntry[];
  initialYear:    number;
  initialMonth:   number;
  units:          CalendarUnitOption[];
}

export function LeaveCalendarClient({ initialEntries, initialYear, initialMonth, units }: Props) {
  const [year,    setYear]    = useState(initialYear);
  const [month,   setMonth]   = useState(initialMonth);
  const [unitId,  setUnitId]  = useState<string | undefined>(undefined);
  const [entries, setEntries] = useState<LeaveCalendarEntry[]>(initialEntries);
  const [isPending, startTransition] = useTransition();

  function navigate(newYear: number, newMonth: number, newUnitId?: string) {
    startTransition(async () => {
      const data = await getLeaveCalendarData({ year: newYear, month: newMonth, unitId: newUnitId });
      setYear(newYear);
      setMonth(newMonth);
      setEntries(data);
    });
  }

  function prevMonth() {
    const [ny, nm] = month === 1 ? [year - 1, 12] : [year, month - 1];
    navigate(ny, nm, unitId);
  }

  function nextMonth() {
    const [ny, nm] = month === 12 ? [year + 1, 1] : [year, month + 1];
    navigate(ny, nm, unitId);
  }

  function handleUnitChange(id: string) {
    const newUnit = id === "" ? undefined : id;
    setUnitId(newUnit);
    navigate(year, month, newUnit);
  }

  const onLeaveCount = useMemo(() => new Set(entries.map(e => e.userId)).size, [entries]);

  // Overlap: 2+ employees from same unit on leave same day.
  // When no unit filter, shows org-wide overlap (any 2 users same day).
  const hasOverlap = useMemo(() => {
    const lastDay = new Date(year, month, 0).getDate();
    for (let d = 1; d <= lastDay; d++) {
      const cur = new Date(year, month - 1, d);
      const onThisDay = entries.filter(e => {
        const s  = new Date(e.startDate + "T00:00:00");
        const en = new Date(e.endDate   + "T00:00:00");
        return cur >= s && cur <= en;
      });
      if (new Set(onThisDay.map(c => c.userId)).size >= 2) return true;
    }
    return false;
  }, [entries, year, month]);

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Month navigation */}
        <div className="flex items-center gap-1">
          <button
            onClick={prevMonth}
            disabled={isPending}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors disabled:opacity-50"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="min-w-[120px] text-center text-sm font-semibold text-foreground">
            {year} · {MN_MONTHS[month - 1]}
          </span>
          <button
            onClick={nextMonth}
            disabled={isPending}
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-border hover:bg-muted transition-colors disabled:opacity-50"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Unit filter */}
        {units.length > 0 && (
          <select
            value={unitId ?? ""}
            onChange={(e) => handleUnitChange(e.target.value)}
            disabled={isPending}
            className="h-8 rounded-lg border border-border bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
          >
            <option value="">Бүх нэгж</option>
            {units.map(u => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        )}

        {/* Stats */}
        <div className="ml-auto flex items-center gap-3 text-sm">
          {isPending && (
            <span className="text-muted-foreground text-xs">Уншиж байна...</span>
          )}
          <span className="text-muted-foreground">
            <span className="font-semibold text-foreground">{onLeaveCount}</span> ажилтан амралттай
          </span>
          {hasOverlap && (
            <span
              className="flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-medium text-amber-700 dark:bg-amber-900/30 dark:text-amber-400"
              title={unitId ? "Сонгосон нэгжид нэг өдөр 2+ ажилтан амралттай" : "Нэг өдөр 2+ ажилтан амралттай (нэгжийн шүүлтүүрийг ашиглана уу)"}
            >
              <span className="h-1.5 w-1.5 rounded-full bg-amber-500" />
              {unitId ? "Нэгжид давхцал бий" : "Давхцал бий"}
            </span>
          )}
        </div>
      </div>

      {/* Timeline */}
      <div className={isPending ? "opacity-60 pointer-events-none" : ""}>
        <LeaveTimeline entries={entries} year={year} month={month} />
      </div>
    </div>
  );
}
