"use client";

import { useState } from "react";
import { Search, Puzzle, ClipboardList, Percent, Timer } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { formatNumber } from "@/lib/utils/format";
import type { WordSearchReportData } from "@/server/actions/wordsearch-report";
import {
  ByPuzzleTable, ByEmployeeTable, formatWordSearchDuration,
} from "@/app/(app)/(guarded)/wordsearch/report/_components/WordSearchReportTables";

interface Props {
  data: WordSearchReportData;
}

export function QuizWordSearchTab({ data }: Props) {
  const [searchQuery, setSearchQuery] = useState("");
  const m = data.metrics;

  const cards: { label: string; value: string; hint: string; icon: LucideIcon; color: string }[] = [
    { label: "Нийт үг олдог", value: `${formatNumber(m.totalPuzzles)} ш`, hint: "Тоглогдсон",       icon: Puzzle,        color: "text-sky-500" },
    { label: "Оролдлого",     value: `${formatNumber(m.totalAttempts)} ш`, hint: "Дуусгасан",         icon: ClipboardList, color: "text-indigo-500" },
    { label: "Дундаж оноо",   value: m.avgScorePct === null ? "—" : `${formatNumber(m.avgScorePct)}%`, hint: "Олдсон үгийн хувь", icon: Percent, color: "text-amber-500" },
    { label: "Дундаж хугацаа", value: formatWordSearchDuration(m.avgTimeSeconds), hint: "мин:сек", icon: Timer, color: "text-violet-500" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-base font-semibold text-foreground">Үг олдог</h2>
        <p className="text-xs text-muted-foreground">
          Онооны шкал: олдсон үгийн хувь. Байгууллагын нэгдсэн тайлан (wordsearch:manage эрхтэй харна).
        </p>
      </div>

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

      <ByPuzzleTable rows={data.byPuzzle.filter((r) => r.title.toLowerCase().includes(searchQuery.trim().toLowerCase()))} />
      <ByEmployeeTable rows={data.byEmployee} />
    </div>
  );
}
