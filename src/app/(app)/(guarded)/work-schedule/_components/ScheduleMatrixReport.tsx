"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CalendarOff, Clock, Moon, Layers, Palmtree } from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  getScheduleMatrixReport,
  type ScheduleMatrixData,
  type MatrixMonthCell,
} from "@/server/actions/schedule-report";
import { type OrgUnitOption } from "@/server/actions/monthly-schedule";
import { formatShortName } from "@/lib/utils/format-short-name";
import { matchesPersonName } from "@/lib/utils/name-match";
import { EmployeeNameSearch } from "./EmployeeNameSearch";

interface Props {
  orgUnits: OrgUnitOption[];
  initialYear: number;
  initialMonth: number;
}

// "YYYY-MM" ↔ {year, month}
function toMonthInput(year: number, month: number): string {
  return `${year}-${String(month).padStart(2, "0")}`;
}
function parseMonthInput(v: string): { year: number; month: number } | null {
  const [y, m] = v.split("-").map(Number);
  if (!y || !m || m < 1 || m > 12) return null;
  return { year: y, month: m };
}
// n сар хойшлуулах (сөрөг = өмнөх)
function shiftMonth(year: number, month: number, delta: number): { year: number; month: number } {
  const idx = year * 12 + (month - 1) + delta;
  return { year: Math.floor(idx / 12), month: (idx % 12) + 1 };
}

export function ScheduleMatrixReport({ orgUnits, initialYear, initialMonth }: Props) {
  // Default: сүүлийн 6 сар (одоогийн сар хүртэл)
  const defaultFrom = shiftMonth(initialYear, initialMonth, -5);

  const [from, setFrom]       = useState(toMonthInput(defaultFrom.year, defaultFrom.month));
  const [to, setTo]           = useState(toMonthInput(initialYear, initialMonth));
  const [unitId, setUnitId]   = useState<string | undefined>(undefined);
  const [data, setData]       = useState<ScheduleMatrixData | null>(null);
  const [loading, setLoading] = useState(false);
  const [nameQuery, setNameQuery] = useState("");

  const loadToken = useRef(0);

  const load = useCallback(
    async (fromStr: string, toStr: string, uid: string | undefined) => {
      const f = parseMonthInput(fromStr);
      const t = parseMonthInput(toStr);
      if (!f || !t) return;
      setLoading(true);
      setData(null);
      const token = ++loadToken.current;
      const result = await getScheduleMatrixReport(f.year, f.month, t.year, t.month, uid ?? null);
      if (loadToken.current !== token) return;
      setLoading(false);
      if (result.ok) setData(result.data);
      else toast.error(result.error);
    },
    [],
  );

  useEffect(() => {
    load(from, to, unitId);
  }, [from, to, unitId, load]);

  const monthCount = data?.months.length ?? 0;
  const rows = useMemo(() => (data?.rows ?? []).filter((r) => matchesPersonName(nameQuery, r)), [data, nameQuery]);

  // Багана бүрийн нийт (footer мөр)
  const columnTotals = useMemo(() => {
    if (!data) return null;
    const perMonth: Record<string, MatrixMonthCell> = {};
    const grand: MatrixMonthCell = { workedHours: 0, nightHours: 0, shiftCount: 0, annualLeaveDays: 0 };
    for (const mo of data.months) {
      perMonth[`${mo.year}-${mo.month}`] = { workedHours: 0, nightHours: 0, shiftCount: 0, annualLeaveDays: 0 };
    }
    for (const row of rows) {
      for (const mo of data.months) {
        const key = `${mo.year}-${mo.month}`;
        const c = row.cells[key];
        if (!c) continue;
        perMonth[key].workedHours     += c.workedHours;
        perMonth[key].nightHours      += c.nightHours;
        perMonth[key].shiftCount      += c.shiftCount;
        perMonth[key].annualLeaveDays += c.annualLeaveDays;
      }
      grand.workedHours     += row.total.workedHours;
      grand.nightHours      += row.total.nightHours;
      grand.shiftCount      += row.total.shiftCount;
      grand.annualLeaveDays += row.total.annualLeaveDays;
    }
    const round = (n: number) => Math.round(n * 100) / 100;
    for (const k of Object.keys(perMonth)) {
      perMonth[k].workedHours = round(perMonth[k].workedHours);
      perMonth[k].nightHours  = round(perMonth[k].nightHours);
    }
    grand.workedHours = round(grand.workedHours);
    grand.nightHours  = round(grand.nightHours);
    return { perMonth, grand };
  }, [data, rows]);

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">Эхлэх сар</label>
          <input
            type="month"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">Дуусах сар</label>
          <input
            type="month"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className="h-8 rounded-lg border border-border bg-card px-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
        <div className="flex flex-col gap-1">
          <label className="text-xs font-medium text-muted-foreground">Нэгж</label>
          <Select
            value={unitId ?? "__all__"}
            onValueChange={(v) => setUnitId(v === "__all__" ? undefined : v)}
          >
            <SelectTrigger className="h-8 w-48 text-sm">
              <SelectValue placeholder="Бүх нэгж" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Бүх нэгж</SelectItem>
              {orgUnits.map((u) => (
                <SelectItem key={u.id} value={u.id}>{u.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <EmployeeNameSearch value={nameQuery} onChange={setNameQuery} />
        {monthCount >= 12 && (
          <p className="pb-1.5 text-xs text-warning">
            Дээд тал нь 12 сар харагдана.
          </p>
        )}
      </div>

      {/* Metric legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
        <span className="flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-chart-3" />Ажилласан цаг</span>
        <span className="flex items-center gap-1"><Moon className="h-3.5 w-3.5 text-warning" />Шөнийн цаг</span>
        <span className="flex items-center gap-1"><Layers className="h-3.5 w-3.5 text-chart-8" />Ээлжийн тоо</span>
        <span className="flex items-center gap-1"><Palmtree className="h-3.5 w-3.5 text-success" />Ээлжийн амралт (өдөр)</span>
      </div>

      {/* Table */}
      {loading ? (
        <div className="space-y-2">
          {[...Array(6)].map((_, i) => (
            <div key={i} className="h-10 rounded-lg bg-muted animate-pulse" />
          ))}
        </div>
      ) : data && rows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-16 text-muted-foreground">
          <CalendarOff className="h-8 w-8 opacity-40" />
          <p className="text-sm">
            {data.rows.length > 0 ? "Ийм нэртэй ажилтан олдсонгүй." : "Сонгосон хугацаанд өгөгдөл байхгүй байна."}
          </p>
        </div>
      ) : data ? (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <p className="border-b border-border px-4 py-2 text-[11px] text-muted-foreground md:hidden">← Хүснэгтийг хажуу тийш гүйлгэнэ үү</p>
          <div className="overflow-x-auto">
            <table className="min-w-max border-collapse text-sm">
              <thead>
                {/* Row 1: month group headers */}
                <tr className="border-b border-border bg-muted/40">
                  <th
                    rowSpan={2}
                    className="sticky left-0 z-20 bg-muted border-r border-border px-4 py-2 text-left align-bottom font-medium text-muted-foreground"
                    style={{ minWidth: 180 }}
                  >
                    Ажилтан
                  </th>
                  {data.months.map((mo, i) => (
                    <th
                      key={`${mo.year}-${mo.month}`}
                      colSpan={4}
                      className={`px-2 py-1.5 text-center font-semibold text-foreground border-border ${i > 0 ? "border-l" : ""}`}
                    >
                      <div className="leading-tight">{mo.month}-р сар</div>
                      <div className="text-[10px] font-normal text-muted-foreground">{mo.year}</div>
                    </th>
                  ))}
                  <th
                    colSpan={4}
                    className="border-l-2 border-border bg-primary/5 px-2 py-1.5 text-center font-semibold text-primary"
                  >
                    Нийт
                  </th>
                </tr>
                {/* Row 2: metric sub-headers */}
                <tr className="border-b border-border bg-muted/20 text-[11px] text-muted-foreground">
                  {data.months.map((mo, i) => (
                    <MetricHeadGroup key={`h-${mo.year}-${mo.month}`} leftBorder={i > 0} />
                  ))}
                  <MetricHeadGroup leftBorder strong />
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.employeeId} className="border-b border-border/50 hover:bg-muted/30 transition-colors">
                    <td
                      className="sticky left-0 z-10 bg-card border-r border-border px-4 py-2 whitespace-nowrap"
                      style={{ minWidth: 180 }}
                    >
                      <div className="font-medium text-foreground">{formatShortName(row.lastName, row.firstName)}</div>
                      {row.orgUnitName && (
                        <div className="text-[10px] text-muted-foreground truncate max-w-[160px]">{row.orgUnitName}</div>
                      )}
                    </td>
                    {data.months.map((mo, i) => (
                      <CellGroup
                        key={`${row.employeeId}-${mo.year}-${mo.month}`}
                        cell={row.cells[`${mo.year}-${mo.month}`]}
                        leftBorder={i > 0}
                      />
                    ))}
                    <CellGroup cell={row.total} leftBorder strong />
                  </tr>
                ))}
              </tbody>
              {columnTotals && (
                <tfoot>
                  <tr className="border-t-2 border-border bg-muted/40 font-semibold">
                    <td className="sticky left-0 z-10 bg-muted border-r border-border px-4 py-2 text-foreground" style={{ minWidth: 180 }}>
                      Нийт ({rows.length})
                    </td>
                    {data.months.map((mo, i) => (
                      <CellGroup
                        key={`t-${mo.year}-${mo.month}`}
                        cell={columnTotals.perMonth[`${mo.year}-${mo.month}`]}
                        leftBorder={i > 0}
                        footer
                      />
                    ))}
                    <CellGroup cell={columnTotals.grand} leftBorder strong footer />
                  </tr>
                </tfoot>
              )}
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}

// ── Sub-header group (4 metrics) ──────────────────────────────

function MetricHeadGroup({ leftBorder, strong }: { leftBorder?: boolean; strong?: boolean }) {
  const base = "px-2 py-1 text-center font-normal";
  return (
    <>
      <th className={`${base} ${leftBorder ? (strong ? "border-l-2" : "border-l") + " border-border" : ""} ${strong ? "bg-primary/5" : ""}`} title="Ажилласан цаг">Цаг</th>
      <th className={`${base} ${strong ? "bg-primary/5" : ""}`} title="Шөнийн цаг">Шөнө</th>
      <th className={`${base} ${strong ? "bg-primary/5" : ""}`} title="Ээлжийн тоо">Ээлж</th>
      <th className={`${base} ${strong ? "bg-primary/5" : ""}`} title="Ээлжийн амралт (ажлын өдөр)">ЭА</th>
    </>
  );
}

// ── Cell group (4 metric values) ──────────────────────────────

function CellGroup({
  cell, leftBorder, strong, footer,
}: {
  cell: MatrixMonthCell | undefined;
  leftBorder?: boolean;
  strong?: boolean;
  footer?: boolean;
}) {
  const c = cell ?? { workedHours: 0, nightHours: 0, shiftCount: 0, annualLeaveDays: 0 };
  const base = `px-2 py-2 text-center tabular-nums ${footer ? "" : ""}`;
  const bg   = strong ? "bg-primary/5" : "";
  const dim  = "text-muted-foreground";
  return (
    <>
      <td className={`${base} ${bg} ${leftBorder ? (strong ? "border-l-2" : "border-l") + " border-border" : ""} font-medium ${c.workedHours ? "text-chart-3" : dim}`}>
        {c.workedHours || "—"}
      </td>
      <td className={`${base} ${bg} ${c.nightHours ? "text-warning" : dim}`}>
        {c.nightHours || "—"}
      </td>
      <td className={`${base} ${bg} ${c.shiftCount ? "text-foreground" : dim}`}>
        {c.shiftCount || "—"}
      </td>
      <td className={`${base} ${bg} ${c.annualLeaveDays ? "text-success" : dim}`}>
        {c.annualLeaveDays || "—"}
      </td>
    </>
  );
}
