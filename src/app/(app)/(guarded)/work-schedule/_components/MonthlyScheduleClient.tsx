"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, Loader2 } from "lucide-react";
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
  bulkSetEntries,
  approveSchedule,
  lockSchedule,
  type ScheduleMatrixData,
  type OrgUnitOption,
  type PositionOption,
} from "@/server/actions/monthly-schedule";

/** Returns dates D+4, D+8, ... up to end of month (same year+month as startDate). */
function computeCycleDates(startDate: string, year: number, month: number): string[] {
  const lastDay = new Date(year, month, 0).getDate();
  const startDay = parseInt(startDate.slice(8, 10), 10);
  const mm = String(month).padStart(2, "0");
  const dates: string[] = [];
  let d = startDay + 4;
  while (d <= lastDay) {
    dates.push(`${year}-${mm}-${String(d).padStart(2, "0")}`);
    d += 4;
  }
  return dates;
}
import { ScheduleMatrix } from "./ScheduleMatrix";
import { sortByFirstWorkDay } from "@/lib/work-schedule/shift-options";
import { ConfirmDialog, StatusBadge } from "@/components/shared";
import { makeCanvasSafeColor, canvasColorResolver } from "@/lib/utils/canvas-color";
import { SCHEDULE_STATUS_LABELS } from "@/lib/work-schedule/rules";

const MONTH_LABELS = [
  "", "1-р сар", "2-р сар", "3-р сар", "4-р сар",
  "5-р сар", "6-р сар", "7-р сар", "8-р сар",
  "9-р сар", "10-р сар", "11-р сар", "12-р сар",
];

function pad(n: number) {
  return String(n).padStart(2, "0");
}

interface MonthlyScheduleClientProps {
  orgUnits: OrgUnitOption[];
  rotatingPositions: PositionOption[];
  initialYear: number;
  initialMonth: number;
}

export function MonthlyScheduleClient({
  orgUnits,
  rotatingPositions,
  initialYear,
  initialMonth,
}: MonthlyScheduleClientProps) {
  const [year, setYear]           = useState(initialYear);
  const [month, setMonth]         = useState(initialMonth);
  const [unitId, setUnitId]       = useState<string | undefined>(undefined);
  const [positionId, setPositionId] = useState<string | undefined>(undefined);
  const [matrix, setMatrix]       = useState<ScheduleMatrixData | null>(null);
  const [loading, setLoading]     = useState(false);
  const [pending, setPending]     = useState<Set<string>>(new Set());
  const [exporting, setExporting] = useState(false);

  const matrixRef        = useRef<HTMLDivElement>(null);
  const loadToken        = useRef(0);
  const cyclingEmployees = useRef(new Set<string>());

  const loadMatrix = useCallback(
    async (y: number, m: number, uid: string | undefined) => {
      setLoading(true);
      setMatrix(null);
      const token = ++loadToken.current;
      const result = await getOrCreateScheduleMatrix(y, m, uid);
      if (loadToken.current !== token) return;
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
    setPositionId(undefined); // reset position filter when unit changes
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

  // Filter employees client-side by selected position
  // U-19: ordered by first working day of the month (then shift start, name); people without any
  // shift at the bottom. Recomputed from `matrix.entries`, so a picked cell re-sorts immediately.
  const filteredData = useMemo(() => {
    if (!matrix) return matrix;
    const shiftStart = new Map(matrix.shiftTypes.map((s) => [s.id, s.startTime]));
    const visible = positionId ? matrix.employees.filter((e) => e.positionId === positionId) : matrix.employees;
    return { ...matrix, employees: sortByFirstWorkDay(visible, matrix.entries, shiftStart) };
  }, [matrix, positionId]);

  /** Q-53 / SCHED-002: why a cell can't be changed (the server enforces the same), or null. */
  const cellBlocked = (employeeId: string, date: string): string | null => {
    if (!matrix) return null;
    if (matrix.status === "locked" && !matrix.hasOrgScope) {
      return "Хуваарь түгжигдсэн тул зөвхөн байгууллагын хуваарийн эрхтэй хэрэглэгч засна.";
    }
    const until = matrix.readOnlyAfter[employeeId];
    if (until && date > until) return `Ажилтан ${until}-нд гарсан эсвэл шилжсэн тул түүнээс хойших нүдийг засахгүй.`;
    return null;
  };

  const [transition, setTransition] = useState<"approve" | "lock" | null>(null);
  async function runTransition() {
    if (!matrix || !transition) return;
    const result = transition === "approve" ? await approveSchedule(matrix.scheduleId) : await lockSchedule(matrix.scheduleId);
    if (result.ok) {
      toast.success(transition === "approve" ? "Хуваарь батлагдаж, ажилтнуудад мэдэгдлээ." : "Хуваарь түгжигдлээ.");
      loadMatrix(year, month, unitId);
    } else {
      toast.error(result.error);
    }
  }

  const handleCellSelect = async (
    employeeId: string,
    date: string,
    shiftTypeId: string | null,
    isDayOff: boolean,
  ) => {
    if (!matrix) return;
    const blocked = cellBlocked(employeeId, date);
    if (blocked) { toast.error(blocked); return; }
    const key = `${employeeId}_${date}`;

    // Capture state before optimistic update to determine auto-cycle eligibility
    const selectedSt = shiftTypeId ? matrix.shiftTypes.find((s) => s.id === shiftTypeId) : null;
    const is24h = !isDayOff && (selectedSt?.workHours ?? 0) === 24;
    const empExistingEntries = matrix.entries[employeeId] ?? {};
    const isFirst24h = is24h && !Object.values(empExistingEntries).some(
      (entry) => entry.shiftTypeId && (matrix.shiftTypes.find((s) => s.id === entry.shiftTypeId)?.workHours ?? 0) === 24,
    );

    // Single-cell optimistic update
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
      loadMatrix(year, month, unitId);
      return;
    }

    // Auto-cycle fill: first 24h shift in the month → fill D+4, D+8, ... (skip occupied/leave)
    if (isFirst24h && selectedSt && !cyclingEmployees.current.has(employeeId)) {
      cyclingEmployees.current.add(employeeId);
      const cycleDates = computeCycleDates(date, year, month);
      const empLeaves = matrix.leaves[employeeId] ?? [];
      const toFill = cycleDates.filter((d) =>
        !empExistingEntries[d] &&
        !empLeaves.some((span) => d >= span.startDate && d <= span.endDate),
      );

      if (toFill.length > 0) {
        // Optimistic update for all cycle dates
        const nightH = (selectedSt.startTime && selectedSt.endTime)
          ? calcNightHours(selectedSt.startTime, selectedSt.endTime)
          : 0;
        setMatrix((prev) => {
          if (!prev) return prev;
          const newEntries = { ...prev.entries };
          const empEntries = { ...(newEntries[employeeId] ?? {}) };
          for (const fillDate of toFill) {
            empEntries[fillDate] = {
              entryId:        "",
              shiftTypeId:    selectedSt.id,
              shiftTypeName:  selectedSt.name,
              shiftTypeColor: selectedSt.color,
              workHours:      selectedSt.workHours,
              nightHours:     nightH,
              isDayOff:       false,
              note:           null,
            };
          }
          newEntries[employeeId] = empEntries;
          return { ...prev, entries: newEntries };
        });

        const bulkKeys = toFill.map((d) => `${employeeId}_${d}`);
        setPending((p) => { const s = new Set(p); bulkKeys.forEach((k) => s.add(k)); return s; });
        try {
          const bulkResult = await bulkSetEntries(
            matrix.scheduleId,
            toFill.map((d) => ({ employeeId, workDate: d, shiftTypeId: selectedSt.id, isDayOff: false })),
          );
          if (!bulkResult.ok) {
            toast.error(bulkResult.error ?? "Автомат бөглөхөд алдаа гарлаа.");
            loadMatrix(year, month, unitId);
          } else {
            toast.success(`Автомат бөглөгдлөө (+${toFill.length} ээлж)`);
          }
        } finally {
          setPending((p) => { const s = new Set(p); bulkKeys.forEach((k) => s.delete(k)); return s; });
          cyclingEmployees.current.delete(employeeId);
        }
      }
    }
  };

  const handleCellClear = async (employeeId: string, date: string) => {
    if (!matrix) return;
    const blocked = cellBlocked(employeeId, date);
    if (blocked) { toast.error(blocked); return; }
    const key = `${employeeId}_${date}`;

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

  // ── PNG export ────────────────────────────────────────────────
  const handleExportPng = async () => {
    if (!matrixRef.current || !filteredData) return;
    setExporting(true);
    try {
      const html2canvas = (await import("html2canvas")).default;
      const safeColor = makeCanvasSafeColor(canvasColorResolver());
      const orig = matrixRef.current;

      // html2canvas CSS parser crashes on oklch/oklab (Tailwind v4).
      // Fix: in onclone, remove all stylesheets from the cloned doc so the
      // parser never sees them, then stamp browser-resolved RGB values (and
      // all layout props) as inline styles — html2canvas renders from those. Chrome reports some resolved
      // colours as oklab()/oklch() (alpha classes like bg-muted/40), so those go through safeColor → rgba().
      const STYLE_PROPS = [
        "display", "visibility", "opacity", "boxSizing", "overflow", "overflowX", "overflowY",
        "position", "top", "left", "right", "bottom", "zIndex",
        "width", "height", "minWidth", "maxWidth", "minHeight", "maxHeight",
        "paddingTop", "paddingRight", "paddingBottom", "paddingLeft",
        "marginTop", "marginRight", "marginBottom", "marginLeft",
        "borderCollapse", "borderSpacing",
        "borderTopWidth", "borderRightWidth", "borderBottomWidth", "borderLeftWidth",
        "borderTopStyle", "borderRightStyle", "borderBottomStyle", "borderLeftStyle",
        "borderTopColor", "borderRightColor", "borderBottomColor", "borderLeftColor",
        "borderTopLeftRadius", "borderTopRightRadius",
        "borderBottomLeftRadius", "borderBottomRightRadius",
        "backgroundColor", "color",
        "fontFamily", "fontSize", "fontWeight", "fontStyle", "lineHeight",
        "textAlign", "verticalAlign", "whiteSpace", "textOverflow",
        "flexDirection", "flexWrap", "justifyContent", "alignItems",
      ];

      // The table scrolls sideways inside an overflow-x-auto box: capture its full width, not the visible part.
      const scrollers = [...orig.querySelectorAll<HTMLElement>("*")].filter((el) => {
        const ox = window.getComputedStyle(el).overflowX;
        return (ox === "auto" || ox === "scroll") && el.scrollWidth > el.clientWidth;
      });
      const fullWidth = Math.max(orig.scrollWidth, ...scrollers.map((el) => el.scrollWidth + (orig.clientWidth - el.clientWidth)));
      // Transparent cells sit on the canvas fill — use the page background so dark mode stays dark.
      const pageBg = safeColor(window.getComputedStyle(document.body).backgroundColor);
      const background = !pageBg || pageBg === "transparent" || /, 0\)$/.test(pageBg) ? "white" : pageBg;

      const canvas = await html2canvas(orig, {
        scale: 2,
        useCORS: true,
        backgroundColor: background,
        width:  fullWidth,
        height: orig.scrollHeight,
        windowWidth:  fullWidth,
        windowHeight: orig.scrollHeight,
        onclone: (clonedDoc, clonedEl) => {
          // Remove stylesheets — they contain oklch/oklab which crashes the parser
          clonedDoc.querySelectorAll("style, link[rel='stylesheet']").forEach((el) => el.remove());

          // Copy all layout + color props; colour functions html2canvas cannot parse become rgba()
          const origNodes  = [orig,      ...orig.querySelectorAll<HTMLElement>("*")];
          const cloneNodes = [clonedEl,  ...clonedEl.querySelectorAll<HTMLElement>("*")];
          origNodes.forEach((o, idx) => {
            const cl = cloneNodes[idx];
            if (!(cl instanceof HTMLElement)) return;
            const cs = window.getComputedStyle(o);
            STYLE_PROPS.forEach((p) => {
              try { (cl.style as unknown as Record<string, string>)[p] = safeColor((cs as unknown as Record<string, string>)[p] ?? ""); } catch {}
            });
            if (scrollers.includes(o)) { // unroll the sideways scroll box to the full table width
              cl.style.overflow = cl.style.overflowX = cl.style.overflowY = "visible";
              cl.style.width = `${o.scrollWidth}px`;
              cl.style.maxWidth = "none";
            }
          });
          clonedEl.style.width = `${fullWidth}px`;
          clonedEl.style.maxWidth = "none";
        },
      });
      const url = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      a.href = url;
      a.download = `хуваарь-${year}-${pad(month)}.png`;
      a.click();
    } catch (err) {
      console.error("PNG export error:", err);
      toast.error("Зураг татахад алдаа гарлаа.");
    } finally {
      setExporting(false);
    }
  };

  // ── Excel export ──────────────────────────────────────────────
  // Prevent formula injection: prefix cells that start with formula-trigger chars
  function safeCell(v: string): string {
    return /^[=+\-@\t\r]/.test(v) ? "'" + v : v;
  }

  const handleExportExcel = async () => {
    if (!filteredData) return;
    setExporting(true);
    try {
      const ExcelJS = (await import("exceljs")).default;
      const wb = new ExcelJS.Workbook();
      const ws = wb.addWorksheet(`${year}-${pad(month)}`);

      const days = Array.from({ length: filteredData.daysInMonth }, (_, i) => i + 1);

      // Header row
      ws.addRow([
        "Ажилтан", "Албан тушаал",
        ...days.map((d) => String(d)),
        "Ээлж", "Нийт цаг", "Шөнийн цаг",
      ]);

      // Style header
      const hdr = ws.getRow(1);
      hdr.font = { bold: true };
      hdr.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFE2E8F0" } };

      // Data rows
      for (const emp of filteredData.employees) {
        const empEntries  = filteredData.entries[emp.id] ?? {};
        const leaveSpans  = filteredData.leaves[emp.id] ?? [];
        const isOnLeave   = (dateStr: string) =>
          leaveSpans.some((s) => dateStr >= s.startDate && dateStr <= s.endDate);

        let shiftCount = 0;
        let totalHours = 0;
        let nightHours = 0;

        const dayCells = days.map((d) => {
          const dateStr = `${year}-${pad(month)}-${pad(d)}`;
          if (isOnLeave(dateStr)) return "АМ";
          const entry = empEntries[dateStr];
          if (!entry) return "";
          if (entry.isDayOff) return "АМ";
          if (entry.shiftTypeId) {
            shiftCount++;
            totalHours += entry.workHours ?? 0;
            nightHours += entry.nightHours;
            return entry.shiftTypeName ?? "";
          }
          return "";
        });

        ws.addRow([
          safeCell(`${emp.lastName} ${emp.firstName}`),
          safeCell(emp.positionName ?? ""),
          ...dayCells.map((c) => safeCell(c)),
          shiftCount,
          Math.round(totalHours * 10) / 10,
          Math.round(nightHours * 10) / 10,
        ]);
      }

      // Column widths
      ws.getColumn(1).width = 20;
      ws.getColumn(2).width = 18;
      for (let i = 3; i <= 2 + filteredData.daysInMonth; i++) ws.getColumn(i).width = 5;
      ws.getColumn(3 + filteredData.daysInMonth).width = 6;
      ws.getColumn(4 + filteredData.daysInMonth).width = 8;
      ws.getColumn(5 + filteredData.daysInMonth).width = 10;

      const buffer = await wb.xlsx.writeBuffer();
      const blob = new Blob([buffer], {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `хуваарь-${year}-${pad(month)}.xlsx`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      toast.error("Excel татахад алдаа гарлаа.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        {/* Month navigator */}
        <div className="flex items-center gap-1 rounded-lg border px-1 py-0.5">
          <Button variant="ghost" size="icon" className="size-7" onClick={prevMonth} aria-label="Өмнөх сар">
            <ChevronLeft className="size-4" />
          </Button>
          <span className="min-w-28 text-center text-sm font-medium">
            {year} оны {MONTH_LABELS[month]}
          </span>
          <Button variant="ghost" size="icon" className="size-7" onClick={nextMonth} aria-label="Дараагийн сар">
            <ChevronRight className="size-4" />
          </Button>
        </div>

        {/* Unit filter */}
        {orgUnits.length > 0 && (
          <Select
            value={unitId ?? "all"}
            onValueChange={(v) => setUnitId(v === "all" ? undefined : v)}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Бүх нэгж" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Бүх нэгж</SelectItem>
              {orgUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {/* Position filter */}
        {rotatingPositions.length > 0 && (
          <Select
            value={positionId ?? "all"}
            onValueChange={(v) => setPositionId(v === "all" ? undefined : v)}
          >
            <SelectTrigger className="w-48">
              <SelectValue placeholder="Бүх албан тушаал" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Бүх албан тушаал</SelectItem>
              {rotatingPositions.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        {loading && <Loader2 className="size-4 animate-spin text-muted-foreground" />}

        {/* Export buttons */}
        {filteredData && !loading && (
          <div className="ml-auto flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportPng}
              disabled={exporting}
              className="gap-1.5"
            >
              {exporting ? <Loader2 className="size-3.5 animate-spin" /> : <Download className="size-3.5" />}
              Зураг татах
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              disabled={exporting}
              className="gap-1.5"
            >
              {exporting ? <Loader2 className="size-3.5 animate-spin" /> : <FileSpreadsheet className="size-3.5" />}
              Excel татах
            </Button>
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-muted" />
          Бямба / Ням
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-warning-subtle" />
          Баярын өдөр
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-info-subtle" />
          АМ — Амралт (хуваарь)
        </span>
        <span className="flex items-center gap-1">
          <span className="size-3 rounded-sm bg-success-subtle" />
          АМ — Зөвшөөрөгдсөн амралт
        </span>
      </div>

      {/* Q-53: status + approve / lock (organization-wide schedule:manage only) */}
      {matrix && !loading && (
        <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border bg-card px-4 py-2.5 text-sm">
          <span className="text-muted-foreground">Төлөв:</span>
          <StatusBadge
            variant={matrix.status === "draft" ? "neutral" : matrix.status === "approved" ? "success" : "info"}
            label={SCHEDULE_STATUS_LABELS[matrix.status]}
          />
          <span className="text-xs text-muted-foreground">
            {matrix.status === "draft" && "Батлахад хуваарьтай ажилтнуудад мэдэгдэл очиж, ээлжийн цаг хадгалагдана."}
            {matrix.status === "approved" && "Өөрчлөлт бүрийг ажилтанд мэдэгдэж, бүртгэнэ."}
            {matrix.status === "locked" && "Зөвхөн байгууллагын хуваарийн эрхтэй хэрэглэгч засна (бүртгэгдэнэ)."}
          </span>
          {matrix.hasOrgScope && matrix.status !== "locked" && (
            <Button size="sm" className="ml-auto" onClick={() => setTransition(matrix.status === "draft" ? "approve" : "lock")}>
              {matrix.status === "draft" ? "Батлах" : "Түгжих"}
            </Button>
          )}
        </div>
      )}
      <ConfirmDialog
        open={transition !== null}
        onOpenChange={(v) => { if (!v) setTransition(null); }}
        title={transition === "approve" ? "Сарын хуваарийг батлах уу?" : "Сарын хуваарийг түгжих үү?"}
        description={transition === "approve"
          ? "Хуваарьтай бүх ажилтанд мэдэгдэл очно. Ээлжийн цагийг одоогийн байдлаар хадгална (тайлан өөрчлөгдөхгүй)."
          : "Түгжсэний дараа зөвхөн байгууллагын хуваарийн эрхтэй хэрэглэгч засна."}
        confirmLabel={transition === "approve" ? "Батлах" : "Түгжих"}
        cancelLabel="Болих"
        onConfirm={runTransition}
      />

      {/* Matrix */}
      {loading ? (
        <div className="flex items-center justify-center py-20">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      ) : filteredData ? (
        <div ref={matrixRef}>
          <ScheduleMatrix
            data={filteredData}
            pending={pending}
            onCellSelect={handleCellSelect}
            onCellClear={handleCellClear}
          />
        </div>
      ) : null}
    </div>
  );
}
