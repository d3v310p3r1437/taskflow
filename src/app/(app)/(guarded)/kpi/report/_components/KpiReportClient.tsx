"use client";

import { useState, useEffect, useTransition } from "react";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Cell, LabelList, ResponsiveContainer,
} from "recharts";
import { CHART_TOOLTIP_STYLE } from "@/lib/theme/chart";
import { Loader2 } from "lucide-react";
import { EmptyState, DataCardField } from "@/components/shared";
import { getKpiReport, type KpiReportData } from "@/server/actions/kpi";
import { PeriodPicker } from "../../_components/PeriodPicker";
import { gradeTextClass } from "../../_components/grade";
import type { KpiGrade } from "@/db/schema/kpi";

// Биелэлтийн оноо — хүснэгт ба картад ижил (grade өнгөт).
function renderScore(r: KpiReportData["rows"][number]) {
  return (
    <span className={`font-semibold ${gradeTextClass(r.grade)}`}>
      {r.totalScore === null ? "—" : `${r.totalScore}%`}
      {r.weightWarning && (
        <span className="ml-1 text-xs font-normal text-warning" title="KPI-уудын жингийн нийлбэр 100 биш">
          (жин ≠ 100)
        </span>
      )}
    </span>
  );
}

const SCOPE_LABELS: Record<KpiReportData["scope"], string> = {
  org:  "Байгууллага даяар",
  unit: "Миний нэгж",
  self: "Зөвхөн өөрийн",
};

const GRADE_COLORS: Record<KpiGrade, string> = {
  green: "hsl(var(--success))",
  amber: "hsl(var(--warning))",
  red:   "hsl(var(--danger))",
};

export function KpiReportClient() {
  const [data, setData]      = useState<KpiReportData | null>(null);
  const [error, setError]    = useState<string | null>(null);
  const [isPending, startTr] = useTransition();

  function load(periodStart: string, periodEnd: string) {
    setError(null);
    startTr(async () => {
      const res = await getKpiReport(periodStart, periodEnd);
      if (!res.ok) { setError(res.error); setData(null); return; }
      setData(res.data);
    });
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-4">
        <PeriodPicker onChange={load} />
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
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <Metric label="Хамрах хүрээ" value={SCOPE_LABELS[data.scope]} />
            <Metric label="Ажилтан" value={`${data.employeeCount}`} />
            <Metric label="Дундаж биелэлт" value={data.avgScore === null ? "—" : `${data.avgScore}%`} />
          </div>

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Зэрэглэлийн тархалт */}
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
              <h3 className="mb-1 text-sm font-semibold text-foreground">Зэрэглэлийн тархалт</h3>
              <p className="mb-4 text-xs text-muted-foreground">Нийт биелэлтийн зэрэглэлээр ажилтны тоо.</p>
              <GradeChart distribution={data.gradeDistribution} />
            </div>

            {/* Ажилтнаар */}
            <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
              <h3 className="mb-1 text-sm font-semibold text-foreground">Ажилтнаар</h3>
              <p className="mb-4 text-xs text-muted-foreground">Нийт биелэлтийн оноогоор эрэмбэлсэн.</p>
              {data.rows.length === 0 ? (
                <EmptyState title="Өгөгдөл алга" description="Хамрах ажилтан олдсонгүй." />
              ) : (
                <div className="max-h-[280px] overflow-y-auto">
                  {/* Mobile: карт (<md) */}
                  <div className="md:hidden divide-y divide-border">
                    {data.rows.map((r) => (
                      <div key={r.userId} className="py-3">
                        <p className="text-sm font-semibold text-foreground">{r.lastName} {r.firstName}</p>
                        <div className="mt-1 border-t border-border pt-1">
                          <DataCardField label="KPI">{r.kpiCount}</DataCardField>
                          <DataCardField label="Биелэлт">{renderScore(r)}</DataCardField>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Хүснэгт (md-с дээш) */}
                  <table className="hidden md:table w-full text-sm">
                    <thead className="sticky top-0 bg-card text-muted-foreground">
                      <tr className="text-left">
                        <th className="px-2 py-1.5 font-medium">Ажилтан</th>
                        <th className="px-2 py-1.5 font-medium text-center">KPI</th>
                        <th className="px-2 py-1.5 font-medium text-right">Биелэлт</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.rows.map((r) => (
                        <tr key={r.userId} className="border-t border-border">
                          <td className="px-2 py-1.5 text-foreground">{r.lastName} {r.firstName}</td>
                          <td className="px-2 py-1.5 text-center text-muted-foreground">{r.kpiCount}</td>
                          <td className="px-2 py-1.5 text-right">{renderScore(r)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-4">
      <div className="text-xs uppercase tracking-wider text-muted-foreground">{label}</div>
      <div className="mt-1 text-2xl font-bold text-foreground">{value}</div>
    </div>
  );
}

function GradeChart({ distribution }: { distribution: KpiReportData["gradeDistribution"] }) {

  const hasData = distribution.some((d) => d.count > 0);
  if (!hasData) return <EmptyState title="Өгөгдөл алга" description="Биелэлт тооцогдоогүй." />;

  const gridColor ="hsl(var(--border))";
  const textColor ="hsl(var(--muted-foreground))";
  const boldColor ="hsl(var(--popover-foreground))";
  const tooltipStyle = CHART_TOOLTIP_STYLE;

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart data={distribution} margin={{ top: 24, right: 8, left: -16, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={gridColor} />
        <XAxis dataKey="label" tick={{ fill: textColor, fontSize: 11 }} axisLine={false} tickLine={false} />
        <YAxis allowDecimals={false} tick={{ fill: textColor, fontSize: 11 }} axisLine={false} tickLine={false} />
        <Tooltip
          contentStyle={tooltipStyle}
          cursor={{ fill:"hsl(var(--muted))"}}
          formatter={(value) => [`${value}`, "Ажилтан"]}
        />
        <Bar dataKey="count" radius={[4, 4, 0, 0]} maxBarSize={64}>
          {distribution.map((d) => (
            <Cell key={d.grade} fill={GRADE_COLORS[d.grade]} />
          ))}
          <LabelList
            dataKey="count"
            position="top"
            content={(props) => {
              const { x, y, width, value } = props as { x?: number; y?: number; width?: number; value?: number };
              const n = Number(value ?? 0);
              if (n === 0) return null;
              return (
                <text x={(x ?? 0) + (width ?? 0) / 2} y={(y ?? 0) - 4} textAnchor="middle" fontSize={12} fontWeight={700} fill={boldColor}>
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
