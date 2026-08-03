import { ClipboardList, CheckCircle2, Trophy, Percent, GraduationCap } from "lucide-react";
import { formatNumber } from "@/lib/utils/format";
import type { QuizReportMetrics } from "@/server/actions/quiz-report";

interface Props {
  metrics: QuizReportMetrics;
}

export function QuizMetricCards({ metrics }: Props) {
  const cards = [
    {
      label: "Нийт тест",
      value: `${formatNumber(metrics.totalQuizzes)} ш`,
      hint:  "Энгийн + уралдаан",
      icon:  GraduationCap,
      color: "text-sky-500",
    },
    {
      label: "Энгийн өгсөн",
      value: `${formatNumber(metrics.standardAttempts)} ш`,
      hint:  "Дуусгасан оролдлого",
      icon:  ClipboardList,
      color: "text-indigo-500",
    },
    {
      label: "Уралдаан оролцсон",
      value: `${formatNumber(metrics.liveParticipants)} ш`,
      hint:  "Оролцлого",
      icon:  Trophy,
      color: "text-amber-500",
    },
    {
      label: "Тэнцсэн",
      value: `${formatNumber(metrics.passedCount)} ш`,
      hint:  "Энгийн оролдлого",
      icon:  CheckCircle2,
      color: "text-green-500",
    },
    {
      label: "Дундаж оноо",
      value: metrics.avgScorePct === null ? "—" : `${formatNumber(metrics.avgScorePct)}%`,
      hint:  "Зөвхөн энгийн тест",
      icon:  Percent,
      color: "text-violet-500",
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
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
  );
}
