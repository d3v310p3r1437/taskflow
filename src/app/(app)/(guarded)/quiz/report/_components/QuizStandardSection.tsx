import { EmptyState, DataCardField } from "@/components/shared";
import { formatNumber } from "@/lib/utils/format";
import type {
  QuizStandardQuizRow,
  QuizStandardEmployeeRow,
} from "@/server/actions/quiz-report";

function pctClass(v: number | null): string {
  if (v === null) return "text-muted-foreground";
  return v >= 90
    ? "text-green-600 dark:text-green-400"
    : v >= 70
    ? "text-amber-600 dark:text-amber-400"
    : "text-red-600 dark:text-red-400";
}

// Дундаж %-ийн нүд/талбар — хүснэгт ба картад ижил.
function renderPct(v: number | null) {
  return (
    <span className={`font-semibold ${pctClass(v)}`}>
      {v === null ? "—" : `${formatNumber(v)}%`}
    </span>
  );
}

interface Props {
  byQuiz:     QuizStandardQuizRow[];
  byEmployee: QuizStandardEmployeeRow[];
  isSelf:     boolean;
}

export function QuizStandardSection({ byQuiz, byEmployee, isSelf }: Props) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">Энгийн тест</h2>
        <p className="text-xs text-muted-foreground">
          Онооны шкал: 0–100%. Уралдаанаас тусдаа.
        </p>
      </div>

      {/* By quiz */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground">Тест тус бүрээр</h3>
        </div>
        {byQuiz.length === 0 ? (
          <div className="p-6">
            <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд өгсөн энгийн тест алга." />
          </div>
        ) : (
          <>
            {/* Mobile: карт (<md) */}
            <div className="md:hidden divide-y divide-border">
              {byQuiz.map((r) => (
                <div key={r.quizId} className="p-4">
                  <p className="text-sm font-semibold text-foreground">{r.title}</p>
                  <div className="mt-2 border-t border-border pt-1">
                    <DataCardField label="Өгсөн хүн">{formatNumber(r.takerCount)}</DataCardField>
                    <DataCardField label="Оролдлого">{formatNumber(r.attemptCount)}</DataCardField>
                    <DataCardField label="Тэнцсэн">{formatNumber(r.passedCount)}</DataCardField>
                    <DataCardField label="Дундаж %">{renderPct(r.avgScorePct)}</DataCardField>
                  </div>
                </div>
              ))}
            </div>

            {/* Хүснэгт (md-с дээш) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-muted-foreground">
                    <th className="px-6 py-3 font-medium">Тест</th>
                    <th className="px-4 py-3 font-medium text-right">Өгсөн хүн</th>
                    <th className="px-4 py-3 font-medium text-right">Оролдлого</th>
                    <th className="px-4 py-3 font-medium text-right">Тэнцсэн</th>
                    <th className="px-6 py-3 font-medium text-right">Дундаж %</th>
                  </tr>
                </thead>
                <tbody>
                  {byQuiz.map((r) => (
                    <tr key={r.quizId} className="border-b border-border/50 last:border-0">
                      <td className="px-6 py-3 text-foreground">{r.title}</td>
                      <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.takerCount)}</td>
                      <td className="px-4 py-3 text-right text-muted-foreground">{formatNumber(r.attemptCount)}</td>
                      <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.passedCount)}</td>
                      <td className="px-6 py-3 text-right">{renderPct(r.avgScorePct)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {/* By employee — org/unit scope only */}
      {!isSelf && (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <div className="px-6 py-4 border-b border-border">
            <h3 className="text-sm font-semibold text-foreground">Ажилтнаар</h3>
          </div>
          {byEmployee.length === 0 ? (
            <div className="p-6">
              <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд тест өгсөн ажилтан алга." />
            </div>
          ) : (
            <>
              {/* Mobile: карт (<md) */}
              <div className="md:hidden divide-y divide-border">
                {byEmployee.map((r) => (
                  <div key={r.userId} className="p-4">
                    <p className="text-sm font-semibold text-foreground">{r.lastName} {r.firstName}</p>
                    <div className="mt-2 border-t border-border pt-1">
                      <DataCardField label="Тест">{formatNumber(r.quizCount)}</DataCardField>
                      <DataCardField label="Оролдлого">{formatNumber(r.attemptCount)}</DataCardField>
                      <DataCardField label="Тэнцсэн">{formatNumber(r.passedCount)}</DataCardField>
                      <DataCardField label="Дундаж %">{renderPct(r.avgScorePct)}</DataCardField>
                    </div>
                  </div>
                ))}
              </div>

              {/* Хүснэгт (md-с дээш) */}
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border text-left text-xs text-muted-foreground">
                      <th className="px-6 py-3 font-medium">Ажилтан</th>
                      <th className="px-4 py-3 font-medium text-right">Тест</th>
                      <th className="px-4 py-3 font-medium text-right">Оролдлого</th>
                      <th className="px-4 py-3 font-medium text-right">Тэнцсэн</th>
                      <th className="px-6 py-3 font-medium text-right">Дундаж %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byEmployee.map((r) => (
                      <tr key={r.userId} className="border-b border-border/50 last:border-0">
                        <td className="px-6 py-3 text-foreground">
                          {r.lastName} {r.firstName}
                        </td>
                        <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.quizCount)}</td>
                        <td className="px-4 py-3 text-right text-muted-foreground">{formatNumber(r.attemptCount)}</td>
                        <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.passedCount)}</td>
                        <td className="px-6 py-3 text-right">{renderPct(r.avgScorePct)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
