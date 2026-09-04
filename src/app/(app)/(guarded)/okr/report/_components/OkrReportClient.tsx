"use client";

import { useState, useEffect, useTransition } from "react";
import { useTheme } from "next-themes";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList, ResponsiveContainer,
} from "recharts";
import { Loader2 } from "lucide-react";
import { EmptyState, DataCardField } from "@/components/shared";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import { getOkrReport, type OkrReportData } from "@/server/actions/okr";

const SCOPE_LABELS: Record<OkrReportData["scope"], string> = {
  org:  "Байгууллага даяар",
  unit: "Миний нэгж",
  self: "Зөвхөн өөрийн",
};

// Ахицын өнгө — ProgressBar-тай нийцүүлж (≥70 ногоон / ≥40 шар / улаан)
function progressHex(p: number | null): string {
  if (p == null) return "#94a3b8";
  if (p >= 70) return "#22c55e";
  if (p >= 40) return "#eab308";
  return "#ef4444";
}

// Дундаж ахицын талбар — хүснэгт ба картад ижил (өнгөт).
function renderProgress(v: number | null) {
  return (
    <span className="font-semibold" style={{ color: progressHex(v) }}>
      {v === null ? "—" : `${v}%`}
    </span>
  );
}

export function OkrReportClient({
  cycles, initialCycleId,
}: {
  cycles: { id: string; title: string }[];
  initialCycleId: string;
}) {
  const [cycleId, setCycleId] = useState(initialCycleId);
  const [data, setData]       = useState<OkrReportData | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const [isPending, startTr]  = useTransition();

  useEffect(() => {
    setError(null);
    startTr(async () => {
      const res = await getOkrReport(cycleId);
      if (!res.ok) { setError(res.error); setData(null); return; }
      setData(res.data);
    });
  }, [cycleId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-card p-4">
        <span className="text-sm text-muted-foreground">Мөчлөг:</span>
        <Select value={cycleId} onValueChange={setCycleId}>
          <SelectTrigger className="w-64"><SelectValue /></SelectTrigger>
          <SelectContent>
            {cycles.map((c) => (
              <SelectItem key={c.id} value={c.id}>{c.title}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        {data && (
          <span className="ml-auto text-sm font-medium text-foreground">{SCOPE_LABELS[data.scope]}</span>
        )}
      </div>

      {error && (
        <p className="text-sm text-destructive rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">{error}</p>
      )}

      {isPending && (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}

      {!isPending && data && (
        <>
          {/* Дүн */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Metric label="Нийт зорилго" value={`${data.totalObjectives}`} />
            <Metric label="Биелсэн" value={`${data.achievedCount}`} />
            <Metric label="Дундаж ахиц" value={data.avgProgress === null ? "—" : `${data.avgProgress}%`} />
            <Metric label="Эрсдэлтэй" value={`${data.riskyCount}`} hint="ахиц < 40%" />
          </div>

          {/* Түвшнээр */}
          <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <h3 className="mb-1 text-sm font-semibold text-foreground">Түвшнээр</h3>
            <p className="mb-4 text-xs text-muted-foreground">Зорилгын тоо ба дундаж ахиц түвшин тус бүрээр.</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {data.byLevel.map((l) => (
                <div key={l.level} className="rounded-lg border border-border px-3 py-2.5">
                  <div className="text-xs text-muted-foreground">{l.label}</div>
                  <div className="mt-1 flex items-baseline justify-between">
                    <span className="text-lg font-bold text-foreground">{l.count}</span>
                    <span className="text-sm font-semibold" style={{ color: progressHex(l.avgProgress) }}>
                      {l.avgProgress === null ? "—" : `${l.avgProgress}%`}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Нэгжээр */}
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
              <h3 className="mb-1 text-sm font-semibold text-foreground">Нэгжээр</h3>
              <p className="mb-4 text-xs text-muted-foreground">Нэгжийн зорилгын дундаж ахиц (%).</p>
              <UnitChart rows={data.byUnit} />
            </div>

            {/* Ахицын тархалт */}
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
              <h3 className="mb-1 text-sm font-semibold text-foreground">Ахицын тархалт</h3>
              <p className="mb-4 text-xs text-muted-foreground">Зорилгын ахицын хувиар тоо.</p>
              <DistributionChart rows={data.distribution} />
            </div>
          </div>

          {/* Ажилтнаар */}
          <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <h3 className="mb-1 text-sm font-semibold text-foreground">Ажилтнаар</h3>
            <p className="mb-4 text-xs text-muted-foreground">Ажилтны зорилгын тоо, дундаж ахиц.</p>
            {data.byUser.length === 0 ? (
              <EmptyState title="Өгөгдөл алга" description="Ажилтны зорилго олдсонгүй." />
            ) : (
              <div className="max-h-[320px] overflow-y-auto">
                {/* Mobile: карт (<md) */}
                <div className="md:hidden divide-y divide-border">
                  {data.byUser.map((u) => (
                    <div key={u.userId} className="py-3">
                      <p className="text-sm font-semibold text-foreground">{u.userName}</p>
                      <div className="mt-1 border-t border-border pt-1">
                        <DataCardField label="Зорилго">{u.count}</DataCardField>
                        <DataCardField label="Дундаж ахиц">{renderProgress(u.avgProgress)}</DataCardField>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Хүснэгт (md-с дээш) */}
                <table className="hidden md:table w-full text-sm">
                  <thead className="sticky top-0 bg-card text-muted-foreground">
                    <tr className="text-left">
                      <th className="px-2 py-1.5 font-medium">Ажилтан</th>
                      <th className="px-2 py-1.5 font-medium text-center">Зорилго</th>
                      <th className="px-2 py-1.5 font-medium text-right">Дундаж ахиц</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.byUser.map((u) => (
                      <tr key={u.userId} className="border-t border-border">
                        <td className="px-2 py-1.5 text-foreground">{u.userName}</td>
                        <td className="px-2 py-1.5 text-center text-muted-foreground">{u.count}</td>
                        <td className="px-2 py-1.5 text-right">{renderProgress(u.avgProgress)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

function Metric({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold text-foreground">{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-muted-foreground">{hint}</div>}
    </div>
  );
}

function useChartTheme() {
  const { resolvedTheme } = useTheme();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isDark = mounted && resolvedTheme === "dark";
  return {
    isDark,
    gridColor: isDark ? "#334155" : "#e2e8f0",
    textColor: isDark ? "#94a3b8" : "#64748b",
    boldColor: isDark ? "#e2e8f0" : "#1e293b",
    tooltipStyle: isDark
      ? { backgroundColor: "#1e293b", border: "1px solid #334155", color: "#f1f5f9" }
      : { backgroundColor: "#ffffff", border: "1px solid #e2e8f0", color: "#0f172a" },
    cursorFill: isDark ? "#334155" : "#f1f5f9",
  };
}

function UnitChart({ rows }: { rows: OkrReportData["byUnit"] }) {
  const t = useChartTheme();
  const data = rows.filter((r) => r.avgProgress != null).map((r) => ({ name: r.unitName, value: r.avgProgress as number }));
  if (data.length === 0) return <EmptyState title="Өгөгдөл алга" description="Нэгжийн зорилго тооцогдоогүй." />;

  return (
    <ResponsiveContainer width="100%" height={Math.max(220, data.length * 40)}>
      <BarChart data={data} layout="vertical" margin={{ top: 4, right: 32, left: 8, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={t.gridColor} />
        <XAxis type="number" domain={[0, 100]} tick={{ fill: t.textColor, fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis type="category" dataKey="name" width={110} tick={{ fill: t.textColor, fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={t.tooltipStyle} cursor={{ fill: t.cursorFill }} formatter={(v) => [`${v}%`, "Дундаж ахиц"]} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} maxBarSize={24}>
          {data.map((d, i) => <Cell key={i} fill={progressHex(d.value)} />)}
          <LabelList
            dataKey="value"
            position="right"
            content={(props) => {
              const { x, y, width, height, value } = props as { x?: number; y?: number; width?: number; height?: number; value?: number };
              return (
                <text x={(x ?? 0) + (width ?? 0) + 4} y={(y ?? 0) + (height ?? 0) / 2} dominantBaseline="middle" fontSize={11} fontWeight={700} fill={t.boldColor}>
                  {value}%
                </text>
              );
            }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function DistributionChart({ rows }: { rows: OkrReportData["distribution"] }) {
  const t = useChartTheme();
  const hasData = rows.some((r) => r.count > 0);
  if (!hasData) return <EmptyState title="Өгөгдөл алга" description="Ахиц тооцогдоогүй." />;

  const BUCKET_COLORS = ["#ef4444", "#eab308", "#84cc16", "#22c55e"];

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={rows} margin={{ top: 24, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={t.gridColor} />
        <XAxis dataKey="bucket" tick={{ fill: t.textColor, fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={{ fill: t.textColor, fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip contentStyle={t.tooltipStyle} cursor={{ fill: t.cursorFill }} formatter={(v) => [`${v}`, "Зорилго"]} />
        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={64}>
          {rows.map((_, i) => <Cell key={i} fill={BUCKET_COLORS[i] ?? "#94a3b8"} />)}
          <LabelList
            dataKey="count"
            position="top"
            content={(props) => {
              const { x, y, width, value } = props as { x?: number; y?: number; width?: number; value?: number };
              const n = Number(value ?? 0);
              if (n === 0) return null;
              return (
                <text x={(x ?? 0) + (width ?? 0) / 2} y={(y ?? 0) - 4} textAnchor="middle" fontSize={12} fontWeight={700} fill={t.boldColor}>
                  {n}
                </text>
              );
            }}
          />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
