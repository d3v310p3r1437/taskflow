import type { QuizReportData } from "@/server/actions/quiz-report";
import { QuizMetricCards } from "./QuizMetricCards";
import { QuizStandardSection } from "./QuizStandardSection";
import { QuizLiveSection } from "./QuizLiveSection";
import { QuizResultChart } from "./QuizResultChart";
import { QuizCategoryChart } from "./QuizCategoryChart";
import { QuizTrendChart } from "./QuizTrendChart";

interface Props {
  data:   QuizReportData;
  isSelf: boolean;
}

export function QuizCombinedTab({ data, isSelf }: Props) {
  return (
    <div className="space-y-6">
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
