"use client";

import { useState } from "react";
import { Search, Puzzle, ClipboardList, Percent, Timer } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { EmptyState } from "@/components/shared";
import { formatNumber } from "@/lib/utils/format";
import {
  getCrosswordReport,
  type CrosswordReportData, type CrosswordByItemRow, type CrosswordByEmployeeRow,
} from "@/server/actions/crossword-report";

function pctClass(v: number | null): string {
  if (v === null) return "text-muted-foreground";
  return v >= 90
    ? "text-green-600 dark:text-green-400"
    : v >= 70
    ? "text-amber-600 dark:text-amber-400"
    : "text-red-600 dark:text-red-400";
}

function formatDuration(seconds: number | null): string {
  if (seconds === null) return "—";
  const m = Math.floor(seconds / 60);
  const s = Math.round(seconds % 60);
  return `${m}:${s.toString().padStart(2, "0")}`;
}

interface Props {
  initial: CrosswordReportData;
}

export function CrosswordReportClient({ initial }: Props) {
  const [startInput, setStartInput] = useState("");
  const [endInput, setEndInput] = useState("");
  const [data, setData] = useState<CrosswordReportData>(initial);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasFilter = startInput !== "" || endInput !== "";

  async function apply(startDate?: string, endDate?: string) {
    setLoading(true);
    setError(null);
    const res = await getCrosswordReport({
      startDate: startDate ?? (startInput || undefined),
      endDate:   endDate   ?? (endInput   || undefined),
    });
    setLoading(false);
    if (!res.ok) { setError(res.error); return; }
    setData(res.data);
  }

  function reset() {
    setStartInput("");
    setEndInput("");
    void apply("", "");
  }

  const m = data.metrics;
  const cards: { label: string; value: string; hint: string; icon: LucideIcon; color: string }[] = [
    { label: "Нийт тор",     value: `${formatNumber(m.totalCrosswords)} ш`, hint: "Тоглогдсон",       icon: Puzzle,        color: "text-sky-500" },
    { label: "Оролдлого",    value: `${formatNumber(m.totalAttempts)} ш`,   hint: "Дуусгасан",         icon: ClipboardList, color: "text-indigo-500" },
    { label: "Дундаж оноо",  value: m.avgScorePct === null ? "—" : `${formatNumber(m.avgScorePct)}%`, hint: "Зөв үсгийн хувь", icon: Percent, color: "text-amber-500" },
    { label: "Дундаж хугацаа", value: formatDuration(m.avgTimeSeconds), hint: "мин:сек", icon: Timer, color: "text-violet-500" },
  ];

  return (
    <div className="space-y-6">
      {/* Date filter bar */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Эхлэх огноо</label>
          <input
            type="date"
            value={startInput}
            onChange={(e) => setStartInput(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Дуусах огноо</label>
          <input
            type="date"
            value={endInput}
            onChange={(e) => setEndInput(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <button
          onClick={() => apply()}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90"
        >
          <Search className="h-4 w-4" />
          Хайх
        </button>
        {hasFilter && (
          <button
            onClick={reset}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors"
          >
            Цэвэрлэх
          </button>
        )}
        {loading && <span className="text-xs text-muted-foreground animate-pulse">Уншиж байна...</span>}
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 px-4 py-6 text-center text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Metric cards */}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-border bg-card p-4 shadow-sm">
            <div className="flex items-center gap-2">
              <c.icon className={`h-4 w-4 ${c.color}`} />
              <span className="text-xs text-muted-foreground">{c.label}</span>
            </div>
            <div className="mt-2 text-2xl font-bold text-foreground">{c.value}</div>
            <div className="mt-0.5 text-[10px] text-muted-foreground">{c.hint}</div>
          </div>
        ))}
      </div>

      <ByCrosswordTable rows={data.byCrossword} />
      <ByEmployeeTable rows={data.byEmployee} />
    </div>
  );
}

function ByCrosswordTable({ rows }: { rows: CrosswordByItemRow[] }) {
  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">Тор тус бүрээр</h3>
      </div>
      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд тоглогдсон тор алга." />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-6 py-3 font-medium">Гарчиг</th>
                <th className="px-4 py-3 font-medium text-right">Тоглосон хүн</th>
                <th className="px-4 py-3 font-medium text-right">Дундаж хугацаа</th>
                <th className="px-6 py-3 font-medium text-right">Дундаж %</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.crosswordId} className="border-b border-border/50 last:border-0">
                  <td className="px-6 py-3 text-foreground">{r.title}</td>
                  <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.takerCount)}</td>
                  <td className="px-4 py-3 text-right text-muted-foreground">{formatDuration(r.avgTimeSeconds)}</td>
                  <td className={`px-6 py-3 text-right font-semibold ${pctClass(r.avgScorePct)}`}>
                    {r.avgScorePct === null ? "—" : `${formatNumber(r.avgScorePct)}%`}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function ByEmployeeTable({ rows }: { rows: CrosswordByEmployeeRow[] }) {
  return (
    <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
      <div className="px-6 py-4 border-b border-border">
        <h3 className="text-sm font-semibold text-foreground">Ажилтнаар</h3>
        <p className="mt-0.5 text-xs text-muted-foreground">2-с цөөн тор тоглосон ажилтны дундаж оноог бүдэг өнгөөр тэмдэглэв (хангалттай өгөгдөлгүй).</p>
      </div>
      {rows.length === 0 ? (
        <div className="p-6">
          <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд тор тоглосон ажилтан алга." />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-muted-foreground">
                <th className="px-6 py-3 font-medium">Ажилтан</th>
                <th className="px-4 py-3 font-medium text-right">Тор</th>
                <th className="px-6 py-3 font-medium text-right">Дундаж %</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.userId} className={`border-b border-border/50 last:border-0 ${!r.sufficient ? "opacity-60" : ""}`}>
                  <td className="px-6 py-3 text-foreground">{r.lastName} {r.firstName}</td>
                  <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.attemptCount)}</td>
                  <td className={`px-6 py-3 text-right font-semibold ${pctClass(r.avgScorePct)}`}>
                    {r.avgScorePct === null ? "—" : `${formatNumber(r.avgScorePct)}%`}
                    {!r.sufficient && <span className="ml-1 text-[10px] font-normal text-muted-foreground">(хангалтгүй)</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
