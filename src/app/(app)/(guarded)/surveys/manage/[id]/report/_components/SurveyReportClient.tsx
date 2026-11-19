"use client";

import type { ReactNode } from "react";
import { Users, CheckCircle2, Percent, EyeOff, MessageSquare } from "lucide-react";
import { SURVEY_QUESTION_TYPE_LABELS } from "@/db/schema/survey";
import { SurveyBarChart } from "./SurveyBarChart";
import type { SurveyReportData, SurveyReportQuestion } from "@/server/actions/survey-report";

interface Props {
  data: SurveyReportData;
}

export function SurveyReportClient({ data }: Props) {
  return (
    <div className="space-y-6">
      {/* Оролцооны метрик */}
      <div className="grid gap-4 sm:grid-cols-3">
        <MetricCard icon={<Users className="h-4 w-4" />} label="Нийт хамрах хүрээ" value={`${data.totalTargets}`} />
        <MetricCard icon={<CheckCircle2 className="h-4 w-4" />} label="Хариулсан" value={`${data.respondedCount}`} />
        <MetricCard icon={<Percent className="h-4 w-4" />} label="Оролцоо" value={`${data.participationPct}%`} />
      </div>

      {data.isAnonymous && (
        <div className="rounded-lg border border-border bg-muted/30 px-4 py-3 flex items-center gap-2 text-sm text-muted-foreground">
          <EyeOff className="h-4 w-4 shrink-0" />
          Энэ судалгаа нэр нууц. Тайланд хэн юу хариулсныг харуулахгүй — зөвхөн нэгдсэн үр дүн
          (текст хариултууд холилдсон дарааллаар).
        </div>
      )}

      {data.belowAnonThreshold ? (
        <div className="rounded-xl border border-dashed border-border px-6 py-10 text-center text-sm text-muted-foreground">
          Нэр нууц судалгааны үр дүн хамгийн багадаа {data.anonThreshold} хүн хариулсны дараа харагдана
          (одоо {data.respondedCount}). Цөөн хариулттай үед хариулагчийг таних боломжтой тул нууцлав.
        </div>
      ) : (
        /* Асуулт бүрээр */
        <div className="space-y-5">
          {data.questions.map((q, i) => (
            <QuestionReport key={q.id} index={i + 1} q={q} isAnonymous={data.isAnonymous} />
          ))}
        </div>
      )}
    </div>
  );
}

function MetricCard({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="flex items-center gap-2 text-muted-foreground text-xs font-medium mb-2">
        {icon}
        {label}
      </div>
      <p className="text-2xl font-semibold text-foreground">{value}</p>
    </div>
  );
}

function QuestionReport({ index, q, isAnonymous }: { index: number; q: SurveyReportQuestion; isAnonymous: boolean }) {
  return (
    <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
      <div className="mb-4">
        <p className="text-sm font-medium text-foreground">
          <span className="text-muted-foreground mr-1.5">{index}.</span>
          {q.text}
        </p>
        <p className="text-xs text-muted-foreground mt-1">
          {SURVEY_QUESTION_TYPE_LABELS[q.type]} · {q.respondentCount} хариулт
        </p>
      </div>

      {(q.type === "single" || q.type === "multiple") && (
        q.respondentCount === 0
          ? <EmptyAnswers />
          : (
            <div className="space-y-4">
              <SurveyBarChart data={q.options.map((o) => ({ label: o.text, count: o.count }))} />
              <div className="space-y-1.5">
                {q.options.map((o) => (
                  <div key={o.id} className="flex items-center gap-3 text-sm">
                    <span className="flex-1 text-foreground truncate">{o.text}</span>
                    <span className="text-muted-foreground tabular-nums">{o.count}</span>
                    <span className="w-12 text-right font-medium text-foreground tabular-nums">{o.percentage}%</span>
                  </div>
                ))}
              </div>
            </div>
          )
      )}

      {q.type === "likert" && (
        q.respondentCount === 0
          ? <EmptyAnswers />
          : (
            <div className="space-y-4">
              <div className="flex items-baseline gap-2">
                <span className="text-sm text-muted-foreground">Дундаж:</span>
                <span className="text-xl font-semibold text-foreground">{q.likertAverage ?? "—"}</span>
              </div>
              {(q.likertMinLabel || q.likertMaxLabel) && (
                <p className="text-xs text-muted-foreground">
                  {q.likertMinLabel} → {q.likertMaxLabel}
                </p>
              )}
              <SurveyBarChart
                data={q.likertDistribution.map((d) => ({ label: `${d.value}`, count: d.count }))}
                color="hsl(var(--chart-3))"
              />
            </div>
          )
      )}

      {q.type === "text" && (
        q.textAnswers.length === 0
          ? <EmptyAnswers />
          : (
            <div className="space-y-2">
              {q.textAnswers.map((t, i) => (
                <div key={i} className="rounded-lg border border-border bg-muted/20 px-3 py-2">
                  <p className="text-sm text-foreground whitespace-pre-wrap break-words">{t.text}</p>
                  {!isAnonymous && t.respondentName && (
                    <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
                      <MessageSquare className="h-3 w-3" />
                      {t.respondentName}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )
      )}
    </div>
  );
}

function EmptyAnswers() {
  return <p className="text-sm text-muted-foreground italic">Хариулт алга.</p>;
}
