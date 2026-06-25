"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { calcNightHours } from "@/lib/utils/night-hours";
import {
  getOrCreateScheduleMatrix,
  setScheduleEntry,
  clearScheduleEntry,
  type ScheduleMatrixData,
  type OrgUnitOption,
} from "@/server/actions/monthly-schedule";
import { ScheduleMatrix } from "./ScheduleMatrix";

const MONTH_LABELS = [
  "", "1-р сар", "2-р сар", "3-р сар", "4-р сар",
  "5-р сар", "6-р сар", "7-р сар", "8-р сар",
  "9-р сар", "10-р сар", "11-р сар", "12-р сар",
];

interface MonthlyScheduleClientProps {
  orgUnits: OrgUnitOption[];
  initialYear: number;
  initialMonth: number;
}

export function MonthlyScheduleClient({
  orgUnits,
  initialYear,
  initialMonth,
}: MonthlyScheduleClientProps) {
  const [year, setYear]         = useState(initialYear);
  const [month, setMonth]       = useState(initialMonth);
  const [unitId, setUnitId]     = useState<string | undefined>(undefined);
  const [matrix, setMatrix]     = useState<ScheduleMatrixData | null>(null);
  const [loading, setLoading]   = useState(false);
  const [pending, setPending]   = useState<Set<string>>(new Set());

  // Track the latest load token to ignore stale responses
  const loadToken = useRef(0);

  const loadMatrix = useCallback(
    async (y: number, m: number, uid: string | undefined) => {
      setLoading(true);
      setMatrix(null);
      const token = ++loadToken.current;
      const result = await getOrCreateScheduleMatrix(y, m, uid);
      if (loadToken.current !== token) return; // stale
      setLoading(false);
      if (result.ok) {
        setMatrix(result.data);
      } else {
        toast.error(result.error ?? "Хуваарь ачаалахад алдаа гарлаа.");
      }
    },
    [],
  );

  useEffect(() => {
    loadMatrix(year, month, unitId);
  }, [year, month, unitId, loadMatrix]);

  const prevMonth = () => {
    if (month === 1) { setYear((y) => y - 1); setMonth(12); }
    else setMonth((m) => m - 1);
  };
  const nextMonth = () => {
    if (month === 12) { setYear((y) => y + 1); setMonth(1); }
    else setMonth((m) => m + 1);
  };

  const handleCellSelect = async (
    employeeId: string,
    date: string,
    shiftTypeId: string | null,
    isDayOff: boolean,
  ) => {
    if (!matrix) return;
    const key = `${employeeId}_${date}`;

    // Optimistic update
    setMatrix((prev) => {
      if (!prev) return prev;
      const newEntries = { ...prev.entries };
      const empEntries = { ...(newEntries[employeeId] ?? {}) };
      const st = prev.shiftTypes.find((s) => s.id === shiftTypeId);
      empEntries[date] = {
        entryId:        empEntries[date]?.entryId ?? "",
        shiftTypeId:    shiftTypeId,
        shiftTypeName:  st?.name ?? null,
        shiftTypeColor: st?.color ?? null,
        workHours:      st?.workHours ?? null,
        nightHours:     (!isDayOff && st?.startTime && st?.endTime)
          ? calcNightHours(st.startTime, st.endTime)
          : 0,
        isDayOff,
        note:           empEntries[date]?.note ?? null,
      };
      newEntries[employeeId] = empEntries;
      return { ...prev, entries: newEntries };
    });

    setPending((p) => new Set(p).add(key));
    const result = await setScheduleEntry(matrix.scheduleId, employeeId, date, shiftTypeId, isDayOff);
    setPending((p) => { const s = new Set(p); s.delete(key); return s; });

    if (!result.ok) {
      toast.error(result.error ?? "Ээлж хадгалахад алдаа гарлаа.");
      // Reload to revert optimistic update
      loadMatrix(year, month, unitId);
    }
  };

  const handleCellClear = async (employeeId: string, date: string) => {
    if (!matrix) return;
    const key = `${employeeId}_${date}`;

    // Optimistic update
    setMatrix((prev) => {
      if (!prev) return prev;
      const newEntries = { ...prev.entries };
      const empEntries = { ...(newEntries[employeeId] ?? {}) };
      delete empEntries[date];
      newEntries[employeeId] = empEntries;
      return { ...prev, entries: newEntries };
    });

    setPending((p) => new Set(p).add(key));
    const result = await clearScheduleEntry(matrix.scheduleId, employeeId, date);
    setPending((p) => { const s = new Set(p); s.delete(key); return s; });

    if (!result.ok) {
      toast.error(result.error ?? "Нүд цэвэрлэхэд алдаа гарлаа.");
      loadMatrix(year, month, unitId);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Month navigator */}
        <div className="flex items-center gap-1 rounded-lg border px-1 py-0.5">
          <Button variant="ghost" size="icon" className="size-7" onClick={prevMonth}>
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-28 text-center text-sm font-medium">
            {year} оны {MONTH_LABELS[month]}
          </span>
          <Button variant="ghost" size="icon" className="size-7" onClick={nextMonth}>
            <ChevronRight className="size-4" />
          </Button>
        </div>

        {/* Unit filter */}
        {orgUnits.length > 0 && (
          <Select
            value={unitId ?? "all"}
            onValueChange={(v) => setUnitId(v === "all" ? undefined : v)}
          >
            <SelectTrigger className="w-52">
              <SelectValue placeholder="Бүх нэгж" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Бүх нэгж</SelectItem>
              {orgUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>
                  {u.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-slate-200 dark:bg-slate-700" />
          Бямба / Ням
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-amber-200 dark:bg-amber-800/50" />
          Баярын өдөр
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-blue-100 dark:bg-blue-900/40" />
          АМ — Амралт
        </span>
      </div>

      {/* Matrix */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : matrix ? (
        <ScheduleMatrix
          data={matrix}
          pending={pending}
          onCellSelect={handleCellSelect}
          onCellClear={handleCellClear}
        />
      ) : null}
    </div>
  );
}
