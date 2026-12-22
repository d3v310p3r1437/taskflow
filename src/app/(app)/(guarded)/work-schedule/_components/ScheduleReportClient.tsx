"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  Users,
  Clock,
  Moon,
  CalendarOff,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  LabelList,
} from "recharts";
import {
  getScheduleSummary,
  type ScheduleSummaryData,
} from "@/server/actions/schedule-report";
import { type OrgUnitOption, type PositionOption } from "@/server/actions/monthly-schedule";
import { formatShortName } from "@/lib/utils/format-short-name";
import { matchesPersonName } from "@/lib/utils/name-match";
import { EmployeeNameSearch } from "./EmployeeNameSearch";
import { calcDayHours } from "@/lib/work-schedule/day-hours";

const MONTH_LABELS = [
  "", "1-р сар", "2-р сар", "3-р сар", "4-р сар",
  "5-р сар", "6-р сар", "7-р сар", "8-р сар",
  "9-р сар", "10-р сар", "11-р сар", "12-р сар",
];

interface Props {
  orgUnits: OrgUnitOption[];
  rotatingPositions: PositionOption[];
  initialYear: number;
  initialMonth: number;
}

export function ScheduleReportClient({ orgUnits, rotatingPositions, initialYear, initialMonth }: Props) {
  const [year, setYear]           = useState(initialYear);
  const [month, setMonth]         = useState(initialMonth);
  const [unitId, setUnitId]       = useState<string | undefined>(undefined);
  const [positionId, setPositionId] = useState<string | undefined>(undefined);
  const [data, setData]           = useState<ScheduleSummaryData | null>(null);
  const [loading, setLoading]     = useState(false);
  const [nameQuery, setNameQuery] = useState("");

  const loadToken = useRef(0);

  const load = useCallback(async (y: number, m: number, uid: string | undefined) => {
    setLoading(true);
    setData(null);
    const token = ++loadToken.current;
    const result = await getScheduleSummary(y, m, uid ?? null);
    if (loadToken.current !== token) return;
    setLoading(false);
    if (result.ok) {
      setData(result.data);
    } else {
      toast.error(result.error);
    }
  }, []);

  useEffect(() => {
    setPositionId(undefined);
    load(year, month, unitId);
  }, [year, month, unitId, load]);

  // rotatingPositions prop is the authoritative list of filterable positions

  // Filter rows by selected position and employee name
  const filteredRows = useMemo(() => {
    if (!data) return null;
    return data.rows.filter((r) => (!positionId || r.positionId === positionId) && matchesPersonName(nameQuery, r));
  }, [data, positionId, nameQuery]);

  // Stat cards computed from filteredRows so position filter also affects cards
  const filteredStats = useMemo(() => {
    if (!filteredRows) return null;
    return {
      employeeCount: filteredRows.length,
      totalShifts:   filteredRows.reduce((a, r) => a + r.totalShifts, 0),
      totalHours:    Math.round(filteredRows.reduce((a, r) => a + r.totalHours, 0) * 100) / 100,
      nightHours:    Math.round(filteredRows.reduce((a, r) => a + r.nightHours, 0) * 100) / 100,
    };
  }, [filteredRows]);

  function prevMonth() {
    if (month === 1) { setYear((y) => y - 1); setMonth(12); }
    else setMonth((m) => m - 1);
  }
  function nextMonth() {
    if (month === 12) { setYear((y) => y + 1); setMonth(1); }
    else setMonth((m) => m + 1);
  }

  // Stacked bar: bottom = day hours, top = night hours, sum = totalHours
  const chartData = filteredRows
    ? [...filteredRows]
        .sort((a, b) => b.totalHours - a.totalHours)
        .slice(0, 25)
        .map((r) => ({
          name:        formatShortName(r.lastName, r.firstName),
          fullName:    `${r.lastName} ${r.firstName}`,
          totalHours:  r.totalHours,
          "Өдрийн цаг": calcDayHours(r.totalHours, r.nightHours),
          "Шөнийн цаг":  r.nightHours,
        }))
    : [];

  return (
    <div className="space-y-5">
      {/* Controls */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="icon" onClick={prevMonth} className="h-8 w-8">
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <span className="min-w-[90px] text-center text-sm font-medium">
            {year} / {MONTH_LABELS[month]}
          </span>
          <Button variant="outline" size="icon" onClick={nextMonth} className="h-8 w-8">
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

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

        {rotatingPositions.length > 0 && (
          <Select
            value={positionId ?? "__all__"}
            onValueChange={(v) => setPositionId(v === "__all__" ? undefined : v)}
          >
            <SelectTrigger className="h-8 w-48 text-sm">
              <SelectValue placeholder="Бүх албан тушаал" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="__all__">Бүх албан тушаал</SelectItem>
              {rotatingPositions.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

        <EmployeeNameSearch value={nameQuery} onChange={setNameQuery} />
      </div>

      {/* Stat cards */}
      {loading ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <div key={i} className="h-24 rounded-xl bg-muted animate-pulse" />
          ))}
        </div>
      ) : filteredStats ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <StatCard
            icon={<Users className="h-5 w-5 text-info" />}
            label="Ажилтан"
            value={filteredStats.employeeCount}
            unit="хүн"
            bg="bg-info-subtle"
          />
          <StatCard
            icon={<Clock className="h-5 w-5 text-chart-8" />}
            label="Нийт ээлж"
            value={filteredStats.totalShifts}
            unit="ээлж"
            bg="bg-chart-8/15"
          />
          <StatCard
            icon={<Clock className="h-5 w-5 text-chart-3" />}
            label="Нийт цаг"
            value={filteredStats.totalHours}
            unit="цаг"
            bg="bg-chart-3/15"
          />
          <StatCard
            icon={<Moon className="h-5 w-5 text-warning" />}
            label="Шөнийн цаг"
            value={filteredStats.nightHours}
            unit="цаг"
            bg="bg-warning-subtle"
          />
        </div>
      ) : null}

      {/* Table */}
      {loading ? (
        <div className="space-y-2">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-10 rounded-lg bg-muted animate-pulse" />
          ))}
        </div>
      ) : filteredRows && filteredRows.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border py-16 text-muted-foreground">
          <CalendarOff className="h-8 w-8 opacity-40" />
          <p className="text-sm">
            {nameQuery.trim() && data?.rows.length ? "Ийм нэртэй ажилтан олдсонгүй." : "Энэ сард хуваарийн өгөгдөл байхгүй байна."}
          </p>
        </div>
      ) : filteredRows ? (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <p className="border-b border-border px-4 py-2 text-[11px] text-muted-foreground md:hidden">← Хүснэгтийг хажуу тийш гүйлгэнэ үү</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground hidden sm:table-cell">#</th>
                  <th className="sticky left-0 z-10 bg-muted px-4 py-3 text-left font-medium text-muted-foreground">Ажилтан</th>
                  <th className="px-4 py-3 text-left font-medium text-muted-foreground">Нэгж</th>
                  <th className="px-4 py-3 text-center font-medium text-muted-foreground">Ээлж</th>
                  <th className="px-4 py-3 text-center font-medium text-muted-foreground">
                    <span className="text-chart-3">Нийт цаг</span>
                  </th>
                  <th className="px-4 py-3 text-center font-medium text-muted-foreground">
                    <span className="flex items-center justify-center gap-1 text-warning">
                      <Moon className="h-3.5 w-3.5" />Шөнийн цаг
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {filteredRows.map((row, idx) => (
                  <tr
                    key={row.employeeId}
                    className="border-b border-border/50 hover:bg-muted/30 transition-colors"
                  >
                    <td className="px-4 py-2.5 text-muted-foreground hidden sm:table-cell">{idx + 1}</td>
                    <td className="sticky left-0 z-10 bg-card px-4 py-2.5 font-medium">
                      {formatShortName(row.lastName, row.firstName)}
                    </td>
                    <td className="px-4 py-2.5 text-muted-foreground">
                      {row.orgUnitName ?? "—"}
                    </td>
                    <td className="px-4 py-2.5 text-center">{row.totalShifts}</td>
                    <td className="px-4 py-2.5 text-center font-semibold text-chart-3">
                      {row.totalHours}
                    </td>
                    <td className="px-4 py-2.5 text-center">
                      {row.nightHours > 0 ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-warning">
                          <Moon className="h-3 w-3" />{row.nightHours}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">0</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {/* Stacked bar chart: day hours (bottom) + night hours (top) = total */}
      {filteredRows && chartData.length > 0 && (
        <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">
            Ажилтнаар цагийн задаргаа
          </h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Нийт цагийн доторх шөнийн цаг (шаргал) харагдана
            {filteredRows.length > 25 && ` — нийт ${filteredRows.length} ажилтнаас ТОП 25`}
          </p>
          {/* Баар тус бүрт хамгийн бага 32px өгч, нарийн дэлгэцэд эргүүлсэн нэрс
              давхцахын оронд хэвтээ гүйлгэдэг болгов. Desktop-д карт өргөнөөс
              бага тул харагдац өөрчлөгдөхгүй. */}
          <div className="overflow-x-auto">
            <div style={{ minWidth: Math.max(chartData.length * 32, 100) }}>
              <ResponsiveContainer width="100%" height={280}>
                <BarChart data={chartData} margin={{ top: 16, right: 8, left: 0, bottom: 44 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    angle={-45}
                    textAnchor="end"
                    interval={0}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }}
                    label={{
                      value: "цаг",
                      angle: -90,
                      position: "insideLeft",
                      style: { fontSize: 11, fill: "hsl(var(--muted-foreground))" },
                    }}
                  />
                  <Tooltip
                    cursor={{ fill: "hsl(var(--muted))", fillOpacity: 0.5 }}
                    formatter={(value, name) => [`${value} цаг`, name]}
                    labelFormatter={(label, payload) => {
                      const fullName   = payload?.[0]?.payload?.fullName ?? label;
                      const totalHours = payload?.[0]?.payload?.totalHours;
                      return totalHours != null
                        ? `${fullName} (нийт ${totalHours}ц)`
                        : fullName;
                    }}
                    contentStyle={{
                      backgroundColor: "hsl(var(--card))",
                      borderColor: "hsl(var(--border))",
                      borderRadius: 8,
                      fontSize: 12,
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 12, paddingTop: 8, display: "flex", flexWrap: "wrap", justifyContent: "center" }} />
                  {/* Stacked: day hours at bottom, night hours on top */}
                  <Bar dataKey="Өдрийн цаг" stackId="a" fill="hsl(var(--chart-8))" maxBarSize={36} />
                  <Bar dataKey="Шөнийн цаг" stackId="a" fill="hsl(var(--warning))" radius={[3, 3, 0, 0]} maxBarSize={36}>
                    <LabelList
                      dataKey="totalHours"
                      position="top"
                      style={{ fontSize: 9, fill: "hsl(var(--muted-foreground))" }}
                      formatter={(v: unknown) => `${v}ц`}
                    />
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ── Stat card ─────────────────────────────────────────────────

interface StatCardProps {
  icon: React.ReactNode;
  label: string;
  value: number;
  unit: string;
  bg: string;
}

function StatCard({ icon, label, value, unit, bg }: StatCardProps) {
  return (
    <div className={`rounded-xl border border-border p-4 shadow-sm ${bg}`}>
      <div className="mb-2 flex items-center gap-2">
        {icon}
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
      </div>
      <p className="text-2xl font-bold text-foreground leading-none">
        {value}
      </p>
      <p className="mt-0.5 text-xs text-muted-foreground">{unit}</p>
    </div>
  );
}
