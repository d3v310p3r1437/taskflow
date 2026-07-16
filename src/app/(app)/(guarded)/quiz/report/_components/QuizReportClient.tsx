"use client";

import { useState, useTransition } from "react";
import { Search } from "lucide-react";
import { getQuizReport } from "@/server/actions/quiz-report";
import type { QuizReportData } from "@/server/actions/quiz-report";
import { QuizMetricCards } from "./QuizMetricCards";
import { QuizStandardSection } from "./QuizStandardSection";
import { QuizLiveSection } from "./QuizLiveSection";
import { QuizResultChart } from "./QuizResultChart";
import { QuizCategoryChart } from "./QuizCategoryChart";
import { QuizTrendChart } from "./QuizTrendChart";

const SCOPE_LABEL: Record<"org" | "unit" | "self", string> = {
  org:  "Байгууллагын нэгдсэн тайлан",
  unit: "Нэгжийн тайлан",
  self: "Миний тестийн статистик",
};

interface Props {
  initial: QuizReportData;
}

export function QuizReportClient({ initial }: Props) {
  const [data,      setData]      = useState<QuizReportData>(initial);
  const [startDate, setStartDate] = useState("");
  const [endDate,   setEndDate]   = useState("");
  const [isPending, startTransition] = useTransition();

  function apply() {
    startTransition(async () => {
      const result = await getQuizReport({
        startDate: startDate || undefined,
        endDate:   endDate   || undefined,
      });
      if (result.ok) setData(result.data);
    });
  }

  function reset() {
    setStartDate("");
    setEndDate("");
    startTransition(async () => {
      const result = await getQuizReport();
      if (result.ok) setData(result.data);
    });
  }

  const hasFilter = startDate !== "" || endDate !== "";
  const isSelf    = data.scope === "self";

  return (
    <div className="space-y-6">
      {/* Scope notice */}
      <div className="rounded-lg border border-border bg-muted/30 px-4 py-2.5 text-sm text-muted-foreground">
        {SCOPE_LABEL[data.scope]}
        {isSelf && <span className="ml-1">— зөвхөн таны статистик.</span>}
      </div>

      {/* Date filter bar */}
      <div className="flex flex-wrap items-end gap-3 rounded-xl border border-border bg-card p-4 shadow-sm">
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Эхлэх огноо</label>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <div className="space-y-1">
          <label className="text-xs text-muted-foreground">Дуусах огноо</label>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
        <button
          onClick={apply}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 disabled:opacity-60"
        >
          <Search className="h-4 w-4" />
          Хайх
        </button>
        {hasFilter && (
          <button
            onClick={reset}
            disabled={isPending}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:text-foreground hover:bg-muted/40 transition-colors disabled:opacity-60"
          >
            Цэвэрлэх
          </button>
        )}
        {isPending && (
          <span className="text-xs text-muted-foreground animate-pulse">Уншиж байна...</span>
        )}
      </div>

      {/* Metric cards */}
      <QuizMetricCards metrics={data.metrics} />

      {/* Charts row */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Энгийн тестийн үр дүн</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Тест тус бүрийн дундаж % ба тэнцсэн хувь (эхний 10).
          </p>
          <QuizResultChart data={data.resultChart} />
        </div>

        <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
          <h3 className="mb-1 text-sm font-semibold text-foreground">Ангилалаар гүйцэтгэл</h3>
          <p className="mb-4 text-xs text-muted-foreground">
            Энгийн тестийн ангилал тус бүрийн зөв хариултын хувь.
          </p>
          <QuizCategoryChart data={data.categoryChart} />
        </div>
      </div>

      <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
        <h3 className="mb-1 text-sm font-semibold text-foreground">Цаг хугацаагаар</h3>
        <p className="mb-4 text-xs text-muted-foreground">
          Сар бүрийн энгийн тест өгсөн ба уралдаанд оролцсон тоо.
        </p>
        <QuizTrendChart data={data.trend} />
      </div>

      {/* Standard section */}
      <QuizStandardSection
        byQuiz={data.standardByQuiz}
        byEmployee={data.standardByEmployee}
        isSelf={isSelf}
      />

      {/* Live section */}
      <QuizLiveSection
        bySession={data.liveBySession}
        byEmployee={data.liveByEmployee}
        isSelf={isSelf}
      />
    </div>
  );
}
