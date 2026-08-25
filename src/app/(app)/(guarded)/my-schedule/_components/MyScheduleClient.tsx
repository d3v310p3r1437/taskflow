"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Moon,
  Clock,
  CalendarX,
  UserX,
  Briefcase,
  Palmtree,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  getMyMonthlySchedule,
  type MyScheduleData,
  type MyScheduleEntry,
} from "@/server/actions/schedule-report";

const MONTH_LABELS = [
  "", "1-р сар", "2-р сар", "3-р сар", "4-р сар",
  "5-р сар", "6-р сар", "7-р сар", "8-р сар",
  "9-р сар", "10-р сар", "11-р сар", "12-р сар",
];

const WEEKDAY_LABELS = ["Ня", "Да", "Мя", "Лх", "Пү", "Ба", "Бя"];

interface Props {
  initialYear: number;
  initialMonth: number;
}

export function MyScheduleClient({ initialYear, initialMonth }: Props) {
  const [year, setYear]     = useState(initialYear);
  const [month, setMonth]   = useState(initialMonth);
  const [data, setData]     = useState<MyScheduleData | null>(null);
  const [loading, setLoading] = useState(false);

  const loadToken = useRef(0);

  const load = useCallback(async (y: number, m: number) => {
    setLoading(true);
    setData(null);
    const token = ++loadToken.current;
    const result = await getMyMonthlySchedule(y, m);
    if (loadToken.current !== token) return;
    setLoading(false);
    if (result.ok) {
      setData(result.data);
    } else {
      toast.error(result.error);
    }
  }, []);

  useEffect(() => { load(year, month); }, [year, month, load]);

  function prevMonth() {
    if (month === 1) { setYear((y) => y - 1); setMonth(12); }
    else setMonth((m) => m - 1);
  }
  function nextMonth() {
    if (month === 12) { setYear((y) => y + 1); setMonth(1); }
    else setMonth((m) => m + 1);
  }

  // Өнөөдрийн өдөр — workDate (ISO)-той харьцуулна.
  const now      = new Date();
  const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

  return (
    <div className="space-y-5">
      {/* Month navigator */}
      <div className="flex items-center gap-1">
        <Button variant="outline" size="icon" onClick={prevMonth} className="h-8 w-8">
          <ChevronLeft className="h-4 w-4" />
        </Button>
        <span className="min-w-[100px] text-center text-sm font-medium">
          {year} / {MONTH_LABELS[month]}
        </span>
        <Button variant="outline" size="icon" onClick={nextMonth} className="h-8 w-8">
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      {/* Loading */}
      {loading && (
        <div className="space-y-3">
          <div className="grid grid-cols-3 gap-4">
            {[...Array(3)].map((_, i) => <div key={i} className="h-20 rounded-xl bg-muted animate-pulse" />)}
          </div>
          <div className="space-y-2">
            {[...Array(6)].map((_, i) => <div key={i} className="h-14 rounded-lg bg-muted animate-pulse" />)}
          </div>
        </div>
      )}

      {/* No profile */}
      {!loading && data?.noProfile && (
        <EmptyIllustration
          icon={<UserX className="h-10 w-10 text-muted-foreground/40" />}
          title="Профайл бүртгэлгүй байна"
          desc="Таны бүртгэлд ажилтны профайл холбогдоогүй байна. HR администраторт хандана уу."
        />
      )}

      {/* Not rotating */}
      {!loading && data && !data.noProfile && !data.isRotating && (
        <EmptyIllustration
          icon={<Clock className="h-10 w-10 text-muted-foreground/40" />}
          title="Та ээлжийн ажилтан биш байна"
          desc="Ээлжийн хуваарь зөвхөн эргэлтийн (rotating) ажилтанд хамаарна."
        />
      )}

      {/* Rotating — has data */}
      {!loading && data?.isRotating && (
        <>
          {/* Summary cards */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <MiniCard
              icon={<Clock className="h-4 w-4 text-indigo-500" />}
              label="Нийт ээлж"
              value={data.totalShifts}
              unit="ээлж"
              bg="bg-indigo-50 dark:bg-indigo-950/30"
            />
            <MiniCard
              icon={<Briefcase className="h-4 w-4 text-sky-500" />}
              label="Өдрийн ажил"
              value={data.dayWorkCount}
              unit="өдөр"
              bg="bg-sky-50 dark:bg-sky-950/30"
            />
            <MiniCard
              icon={<Clock className="h-4 w-4 text-violet-500" />}
              label="Нийт цаг"
              value={data.totalHours}
              unit="цаг"
              bg="bg-violet-50 dark:bg-violet-950/30"
            />
            <MiniCard
              icon={<Moon className="h-4 w-4 text-amber-500" />}
              label="Шөнийн цаг"
              value={data.totalNightHours}
              unit="цаг"
              bg="bg-amber-50 dark:bg-amber-950/30"
            />
            <MiniCard
              icon={<CalendarX className="h-4 w-4 text-slate-500" />}
              label="Амралт"
              value={data.dayOffCount}
              unit="өдөр"
              bg="bg-slate-50 dark:bg-slate-800/30"
            />
            <MiniCard
              icon={<Palmtree className="h-4 w-4 text-emerald-500" />}
              label="Ээлжийн амралт"
              value={data.annualLeaveCount}
              unit="өдөр"
              bg="bg-emerald-50 dark:bg-emerald-950/30"
            />
          </div>

          {/* Entry list */}
          {data.entries.length === 0 ? (
            <EmptyIllustration
              icon={<CalendarX className="h-10 w-10 text-muted-foreground/40" />}
              title="Энэ сард хуваарь байхгүй байна"
              desc="Удирдлага хуваарь оруулсны дараа энд харагдана."
            />
          ) : (
            <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
              <div className="space-y-0 divide-y divide-border/50">
                {data.entries.map((entry) => (
                  <EntryRow key={entry.workDate} entry={entry} isToday={entry.workDate === todayStr} />
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

// ── Entry row ─────────────────────────────────────────────────

function EntryRow({ entry, isToday }: { entry: MyScheduleEntry; isToday: boolean }) {
  const [y, m, d] = entry.workDate.split("-").map(Number);
  const dateObj = new Date(y, m - 1, d);
  const weekday = WEEKDAY_LABELS[dateObj.getDay()];
  const isWeekend = dateObj.getDay() === 0 || dateObj.getDay() === 6;

  return (
    <div
      className={`flex items-center gap-3 px-4 py-3 transition-colors ${
        isToday ? "border-l-2 border-primary bg-primary/5" : "hover:bg-muted/30"
      }`}
    >
      {/* Date block */}
      <div className={`flex w-16 shrink-0 flex-col items-center rounded-lg py-1.5 ${isToday ? "bg-primary" : "bg-muted/50"}`}>
        <span className={`text-[10px] font-medium ${isToday ? "text-primary-foreground/80" : isWeekend ? "text-red-500" : "text-muted-foreground"}`}>
          {weekday}
        </span>
        <span className={`text-lg font-bold leading-none ${isToday ? "text-primary-foreground" : "text-foreground"}`}>{d}</span>
      </div>

      {/* Shift info */}
      {entry.isDayOff ? (
        <div className="flex flex-1 items-center gap-2">
          <span className="text-sm text-blue-600 dark:text-blue-400 font-medium">Амралт</span>
          {entry.note && (
            <span className="text-xs text-muted-foreground">— {entry.note}</span>
          )}
        </div>
      ) : entry.shiftTypeName ? (
        <div className="flex flex-1 flex-wrap items-center gap-2">
          {entry.shiftTypeColor ? (
            <span
              className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: entry.shiftTypeColor }}
            />
          ) : null}
          <span className="text-sm font-medium text-foreground">{entry.shiftTypeName}</span>
          {entry.startTime && entry.endTime && (
            <span className="text-xs text-muted-foreground">
              {entry.startTime}–{entry.endTime}
            </span>
          )}
          {entry.workHours != null && (
            <span className="text-xs text-muted-foreground">{entry.workHours}ц</span>
          )}
          {entry.nightHours > 0 && (
            <Badge
              variant="outline"
              className="h-5 gap-1 border-amber-300 bg-amber-200 px-1.5 text-[10px] text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-400"
            >
              <Moon className="h-2.5 w-2.5" />
              {entry.nightHours}ц шөнийн
            </Badge>
          )}
          {entry.note && (
            <span className="text-xs text-muted-foreground">— {entry.note}</span>
          )}
        </div>
      ) : (
        <span className="text-sm text-muted-foreground">—</span>
      )}

      {isToday && (
        <span className="ml-auto shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
          Өнөөдөр
        </span>
      )}
    </div>
  );
}

// ── Mini card ─────────────────────────────────────────────────

function MiniCard({
  icon, label, value, unit, bg,
}: { icon: React.ReactNode; label: string; value: number; unit: string; bg: string }) {
  return (
    <div className={`rounded-xl border border-border p-3 shadow-sm ${bg}`}>
      <div className="mb-1.5 flex items-center gap-1.5">
        {icon}
        <span className="text-[11px] font-medium text-muted-foreground">{label}</span>
      </div>
      <p className="text-xl font-bold leading-none text-foreground">{value}</p>
      <p className="mt-0.5 text-[11px] text-muted-foreground">{unit}</p>
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────

function EmptyIllustration({
  icon, title, desc,
}: { icon: React.ReactNode; title: string; desc: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-dashed border-border py-16 text-center">
      {icon}
      <p className="text-sm font-medium text-foreground">{title}</p>
      <p className="max-w-xs text-xs text-muted-foreground">{desc}</p>
    </div>
  );
}
