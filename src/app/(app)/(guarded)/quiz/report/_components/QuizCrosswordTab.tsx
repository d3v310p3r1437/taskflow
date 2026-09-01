"use client";

import { useState } from "react";
import { Search, Puzzle, ClipboardList, Percent, Timer } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatNumber } from "@/lib/utils/format";
import type { CrosswordReportData } from "@/server/actions/crossword-report";
import {
  ByCrosswordTable, ByEmployeeTable, formatCrosswordDuration,
} from "@/app/(app)/(guarded)/crossword/report/_components/CrosswordReportTables";

interface Props {
  data: CrosswordReportData;
}

export function QuizCrosswordTab({ data }: Props) {
  const [searchQuery, setSearchQuery] = useState("");
  const m = data.metrics;

  const cards: { label: string; value: string; hint: string; icon: LucideIcon; color: string }[] = [
    { label: "Нийт үгийн сүлжээ", value: `${formatNumber(m.totalCrosswords)} ш`, hint: "Тоглогдсон",       icon: Puzzle,        color: "text-sky-500" },
    { label: "Оролдлого",         value: `${formatNumber(m.totalAttempts)} ш`,   hint: "Дуусгасан",         icon: ClipboardList, color: "text-indigo-500" },
    { label: "Дундаж оноо",       value: m.avgScorePct === null ? "—" : `${formatNumber(m.avgScorePct)}%`, hint: "Зөв үсгийн хувь", icon: Percent, color: "text-amber-500" },
    { label: "Дундаж хугацаа",    value: formatCrosswordDuration(m.avgTimeSeconds), hint: "мин:сек", icon: Timer, color: "text-violet-500" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-foreground">Үгийн сүлжээ</h2>
        <p className="text-xs text-muted-foreground">
          Онооны шкал: зөв үсгийн хувь. Байгууллагын нэгдсэн тайлан (crossword:manage эрхтэй харна).
        </p>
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
