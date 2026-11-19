"use client";

import { useState, useTransition } from "react";
import { Loader2, Target } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { getMyKpi, type MyKpiData } from "@/server/actions/kpi";
import type { KpiItemResult } from "@/lib/kpi/compute";
import { PeriodPicker } from "./PeriodPicker";
import { gradeTextClass, gradeBarClass, formatKpiValue } from "./grade";

export function MyKpiClient() {
  const [data, setData]       = useState<MyKpiData | null>(null);
  const [error, setError]     = useState<string | null>(null);
  const [isPending, startTr]  = useTransition();

  function load(periodStart: string, periodEnd: string) {
    setError(null);
    startTr(async () => {
      const res = await getMyKpi(periodStart, periodEnd);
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
        <p className="text-sm text-destructive rounded-lg border border-destructive/20 bg-destructive/5 px-3 py-2">
          {error}
        </p>
      )}

      {isPending && (
        <div className="flex items-center justify-center py-12 text-muted-foreground">
          <Loader2 className="h-5 w-5 animate-spin" />
        </div>
      )}

      {!isPending && data && (
        data.kpiCount === 0 ? (
          <EmptyState
            title="KPI алга"
            description="Танд хамаарах идэвхтэй KPI одоогоор тодорхойлогдоогүй байна."
          />
        ) : (
          <>
            {/* Нийт оноо */}
            <div className="rounded-xl border border-border bg-card p-6 flex flex-col items-center justify-center">
              <span className="text-xs uppercase tracking-wider text-muted-foreground">Нийт биелэлт</span>
              <span className={`mt-1 text-5xl font-bold ${gradeTextClass(data.totalGrade)}`}>
                {data.totalScore === null ? "—" : `${data.totalScore}%`}
              </span>
              <span className="mt-1 text-xs text-muted-foreground">
                {data.totalScore === null && data.items.reduce((s, it) => s + it.weight, 0) === 0 ? (
                  <span className="text-amber-600 dark:text-amber-500">
                    Жин тохируулаагүй тул нийт оноо тооцогдохгүй
                  </span>
                ) : (
                  `${data.kpiCount} KPI · жинтэй дундаж (KPI бүр дээд тал нь 120%)`
                )}
              </span>
              {data.weightWarning && (
                <span className="mt-1 text-xs text-amber-600 dark:text-amber-500">
                  Таны KPI-уудын жингийн нийлбэр {data.weightSum} байна (100 байх ёстой). Удирдлагадаа мэдэгдэнэ үү.
                </span>
              )}
            </div>

            {/* KPI карт бүр */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {data.items.map((it) => (
                <KpiCard key={it.definitionId} item={it} />
              ))}
            </div>
          </>
        )
      )}
    </div>
  );
}

function KpiCard({ item }: { item: KpiItemResult }) {
  const pct = item.fulfillmentPct;
  const barPct = pct === null ? 0 : Math.min(100, pct);

  return (
    <div className="rounded-xl border border-border bg-card p-4 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Target className="h-4 w-4 shrink-0 text-primary" />
          <span className="text-sm font-semibold text-foreground truncate">{item.name}</span>
        </div>
        <span className="shrink-0 rounded-md bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
          жин {item.weight}
        </span>
      </div>

      {item.description && (
        <p className="text-[11px] leading-tight text-muted-foreground">{item.description}</p>
      )}

      <div className="flex items-end justify-between">
        <div className="text-xs text-muted-foreground">
          Зорилт: <span className="text-foreground">{formatKpiValue(item.targetValue, item.unit)}</span>
          <br />
          Бодит: <span className="text-foreground">{item.hasValue ? formatKpiValue(item.actualValue, item.unit) : "оруулаагүй"}</span>
        </div>
        <span className={`text-2xl font-bold ${gradeTextClass(item.grade)}`}>
          {pct === null ? "—" : `${pct}%`}
        </span>
      </div>

      <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
        <div className={`h-full rounded-full ${gradeBarClass(item.grade)}`} style={{ width: `${barPct}%` }} />
      </div>
    </div>
  );
}
