"use client";

import { useState, useTransition, useMemo, useEffect, useRef } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { LeaveTimeline } from "./LeaveTimeline";
import { getLeaveCalendarData, getYearlyLeaveStats } from "@/server/actions/annual-leave";
import type { LeaveCalendarEntry, CalendarUnitOption, YearlyLeaveMonth } from "@/server/actions/annual-leave";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell,
} from "recharts";
import { useTheme } from "next-themes";

function TypeCheckbox({ checked, onChange, color, label }: {
  checked: boolean;
  onChange: (v: boolean) => void;
  color: string;
  label: string;
}) {
  return (
    <label className="flex items-center gap-1.5 cursor-pointer select-none text-sm text-muted-foreground hover:text-foreground transition-colors">
      <span className={`relative flex h-4 w-4 shrink-0 rounded border ${checked ? "border-transparent" : "border-border bg-card"} ${color} transition-colors`}>
        {checked && (
          <svg className="h-3 w-3 m-auto text-white" viewBox="0 0 12 12" fill="none">
            <path d="M2 6l3 3 5-5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
        <input
          type="checkbox"
          checked={checked}
          onChange={e => onChange(e.target.checked)}
          className="sr-only"
        />
      </span>
      {label}
    </label>
  );
}

const MN_MONTHS = [
  "1-р сар","2-р сар","3-р сар","4-р сар","5-р сар","6-р сар",
  "7-р сар","8-р сар","9-р сар","10-р сар","11-р сар","12-р сар",
];

// ── Yearly overview chart ─────────────────────────────────────────
function YearlyOverview({ year, stats, currentMonth }: {
  year:         number;
  stats:        YearlyLeaveMonth[];
  currentMonth: number;
}) {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const isDark     = mounted && resolvedTheme === "dark";
  const textColor  = isDark ? "#94a3b8" : "#64748b";
  const gridColor  = isDark ? "#1e293b" : "#f1f5f9";
  const tooltipBg  = isDark ? "#1e293b" : "#ffffff";
  const tooltipBdr = isDark ? "#334155" : "#e2e8f0";

  const total   = new Set(stats.flatMap((s) => Array(s.count).fill(s.month))).size; // not meaningful
  const maxCount = Math.max(...stats.map((s) => s.count), 1);
  const peakMonth = stats.reduce((a, b) => (b.count > a.count ? b : a), stats[0]);
  const totalWithLeave = stats.reduce((sum, s) => sum + s.count, 0);

  const chartData = stats.map((s) => ({
    month: s.month,
    label: `${s.month}с`,
    count: s.count,
  }));

  if (stats.every((s) => s.count === 0)) return null;

  return (
    <div className="rounded-xl border border-border bg-card p-4 shadow-sm">
      {/* Header */}
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-foreground">
            {year} оны ээлжийн амралтын жилийн тойм
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Сар бүрийн амралттай ажилтны тоо (зэрэгцэн амарч буй нийт)
          </p>
        </div>
        <div className="flex items-center gap-4 text-xs">
          <div className="text-center">
            <p className="text-lg font-bold text-foreground leading-none">{peakMonth?.count ?? 0}</p>
            <p className="text-muted-foreground">{peakMonth ? MN_MONTHS[peakMonth.month - 1] : "–"} (оргил)</p>
          </div>
          <div className="w-px h-8 bg-border" />
          <div className="text-center">
            <p className="text-lg font-bold text-foreground leading-none">{totalWithLeave}</p>
            <p className="text-muted-foreground">Нийт (давхар тоо)</p>
          </div>
        </div>
      </div>

      {/* Bar chart */}
      <div className="h-[110px]">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 4, right: 4, left: -28, bottom: 0 }} barCategoryGap="25%">
            <XAxis
              dataKey="label"
              tick={{ fill: textColor, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: textColor, fontSize: 10 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              contentStyle={{ backgroundColor: tooltipBg, border: `1px solid ${tooltipBdr}`, borderRadius: 8, color: isDark ? "#f1f5f9" : "#0f172a", fontSize: 12 }}
              labelStyle={{ fontWeight: 600 }}
              formatter={(v) => [`${String(v)} ажилтан`, "Амралттай"]}
              labelFormatter={(label) => String(label)}
            />
            <Bar dataKey="count" radius={[3, 3, 0, 0]} maxBarSize={32}>
              {chartData.map((entry) => (
                <Cell
                  key={entry.month}
                  fill={
                    entry.month === currentMonth
                      ? "#3b82f6"
                      : entry.count === maxCount && entry.count > 0
                        ? "#6366f1"
                        : "#94a3b8"
                  }
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>

      {/* Legend */}
      <div className="mt-1 flex items-center gap-4 text-[11px] text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: "#3b82f6" }} />
          Одоогийн сар
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: "#6366f1" }} />
          Оргил сар
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: "#94a3b8" }} />
          Бусад сар
        </span>
      </div>
    </div>
  );
}

// ── Main client component ─────────────────────────────────────────

interface Props {
  initialEntries:      LeaveCalendarEntry[];
  initialOrgHolidays:  string[];
  initialYear:         number;
  initialMonth:        number;
  units:               CalendarUnitOption[];
  initialYearlyStats:  YearlyLeaveMonth[];
}

export function LeaveCalendarClient({
  initialEntries, initialOrgHolidays, initialYear, initialMonth, units, initialYearlyStats,
}: Props) {
  const [year,          setYear]         = useState(initialYear);
  const [month,         setMonth]        = useState(initialMonth);
  const [unitId,        setUnitId]       = useState<string | undefined>(undefined);
  const [entries,       setEntries]      = useState<LeaveCalendarEntry[]>(initialEntries);
  const [orgHolidays,   setOrgHolidays]  = useState<string[]>(initialOrgHolidays);
  const [showAnnual,    setShowAnnual]   = useState(true);
  const [showLifecycle, setShowLifecycle]= useState(false);
  const [yearlyStats,   setYearlyStats]  = useState<YearlyLeaveMonth[]>(initialYearlyStats);
  const [isPending,     startTransition] = useTransition();
  const prevYear = useRef(initialYear);

  // Re-fetch yearly stats when year changes
  useEffect(() => {
    if (year !== prevYear.current) {
      prevYear.current = year;
      getYearlyLeaveStats(year).then(setYearlyStats);
    }
  }, [year]);

  const filteredEntries = useMemo(() =>
    entries.filter(e =>
      (e.source === "annual"    && showAnnual) ||
      (e.source === "lifecycle" && showLifecycle),
    ),
    [entries, showAnnual, showLifecycle],
  );

  function navigate(newYear: number, newMonth: number, newUnitId?: string) {
    startTransition(async () => {
      const { entries: newEntries, orgHolidays: newHolidays } = await getLeaveCalendarData({ year: newYear, month: newMonth, unitId: newUnitId });
      setYear(newYear);
      setMonth(newMonth);
      setEntries(newEntries);
      setOrgHolidays(newHolidays);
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

  const onLeaveCount = useMemo(() => new Set(filteredEntries.map(e => e.userId)).size, [filteredEntries]);

  // Overlap: 2+ employees from same unit on leave same day.
  const hasOverlap = useMemo(() => {
    const lastDay = new Date(year, month, 0).getDate();
    for (let d = 1; d <= lastDay; d++) {
      const cur = new Date(year, month - 1, d);
      const onThisDay = filteredEntries.filter(e => {
        const s  = new Date(e.startDate + "T00:00:00");
        const en = new Date(e.endDate   + "T00:00:00");
        return cur >= s && cur <= en;
      });
      if (new Set(onThisDay.map(c => c.userId)).size >= 2) return true;
    }
    return false;
  }, [filteredEntries, year, month]);

  return (
    <div className="space-y-4">
      {/* ── Yearly overview ── */}
      <YearlyOverview year={year} stats={yearlyStats} currentMonth={month} />

      {/* ── Controls ── */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Type filter checkboxes */}
        <div className="flex items-center gap-3">
          <TypeCheckbox
            checked={showAnnual}
            onChange={setShowAnnual}
            color={showAnnual ? "bg-primary/70" : ""}
            label="Ээлжийн амралт"
          />
          <TypeCheckbox
            checked={showLifecycle}
            onChange={setShowLifecycle}
            color={showLifecycle ? "bg-amber-500/80" : ""}
            label="Чөлөө, тусгай амралт"
          />
        </div>

        <div className="h-4 w-px bg-border" />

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

      {/* ── Timeline ── */}
      <div className={isPending ? "opacity-60 pointer-events-none" : ""}>
        <LeaveTimeline entries={filteredEntries} year={year} month={month} orgHolidays={orgHolidays} />
      </div>
    </div>
  );
}
