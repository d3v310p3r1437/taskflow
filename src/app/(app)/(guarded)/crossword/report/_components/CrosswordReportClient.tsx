"use client";

import { useState } from "react";
import { Search, Puzzle, ClipboardList, Percent, Timer } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatNumber } from "@/lib/utils/format";
import {
  getCrosswordReport,
  type CrosswordReportData,
} from "@/server/actions/crossword-report";
import { ByCrosswordTable, ByEmployeeTable, formatCrosswordDuration } from "./CrosswordReportTables";

interface Props {
  initial: CrosswordReportData;
}

export function CrosswordReportClient({ initial }: Props) {
  const [startInput, setStartInput] = useState("");
  const [endInput, setEndInput] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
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
    { label: "Нийт үгийн сүлжээ", value: `${formatNumber(m.totalCrosswords)} ш`, hint: "Тоглогдсон",   icon: Puzzle,        color: "text-sky-500" },
    { label: "Оролдлого",    value: `${formatNumber(m.totalAttempts)} ш`,   hint: "Дуусгасан",         icon: ClipboardList, color: "text-indigo-500" },
    { label: "Дундаж оноо",  value: m.avgScorePct === null ? "—" : `${formatNumber(m.avgScorePct)}%`, hint: "Зөв үсгийн хувь", icon: Percent, color: "text-amber-500" },
    { label: "Дундаж хугацаа", value: formatCrosswordDuration(m.avgTimeSeconds), hint: "мин:сек", icon: Timer, color: "text-violet-500" },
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

      {/* Гарчгаар хайх — client-side, аль хэдийн ачаалагдсан жагсаалт дотор */}
      <div className="flex items-center gap-2 rounded-xl border border-border bg-card p-3 shadow-sm">
        <Search className="h-4 w-4 text-muted-foreground shrink-0" />
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Гарчгаар хайх..."
          className="w-full bg-transparent text-sm text-foreground placeholder:text-muted-foreground focus:outline-none"
        />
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

      <ByCrosswordTable rows={data.byCrossword.filter((r) => r.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))} />
      <ByEmployeeTable rows={data.byEmployee} />
    </div>
  );
}
