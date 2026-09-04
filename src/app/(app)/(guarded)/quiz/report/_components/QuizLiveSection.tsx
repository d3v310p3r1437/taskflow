import { EmptyState, DataCardField } from "@/components/shared";
import { formatDate, formatNumber } from "@/lib/utils/format";
import type {
  QuizLiveSessionRow,
  QuizLiveEmployeeRow,
} from "@/server/actions/quiz-report";

// Дээд оноо — хүснэгт ба картад ижил amber тодотголтой.
function renderTopScore(v: number) {
  return <span className="font-semibold text-amber-600 dark:text-amber-400">{formatNumber(v)}</span>;
}

interface Props {
  bySession:  QuizLiveSessionRow[];
  byEmployee: QuizLiveEmployeeRow[];
  isSelf:     boolean;
}

export function QuizLiveSection({ bySession, byEmployee, isSelf }: Props) {
  return (
    <section className="space-y-4">
      <div>
        <h2 className="text-base font-semibold text-foreground">Уралдаан (live)</h2>
        <p className="text-xs text-muted-foreground">
          Онооны шкал: хурдны оноо. Энгийн %-тэй хольж болохгүй.
        </p>
      </div>

      {/* By session */}
      <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-border">
          <h3 className="text-sm font-semibold text-foreground">Сесс тус бүрээр</h3>
        </div>
        {bySession.length === 0 ? (
          <div className="p-6">
            <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд оролцсон уралдаан алга." />
          </div>
        ) : (
          <>
            {/* Mobile: карт (<md) */}
            <div className="md:hidden divide-y divide-border">
              {bySession.map((r) => (
                <div key={r.sessionId} className="p-4">
                  <p className="text-sm font-semibold text-foreground">{r.quizTitle}</p>
                  <div className="mt-2 border-t border-border pt-1">
                    <DataCardField label="Огноо">{r.startedAt ? formatDate(r.startedAt) : "—"}</DataCardField>
                    <DataCardField label="Оролцогч">{formatNumber(r.participantCount)}</DataCardField>
                    <DataCardField label="Дундаж оноо">{r.avgScore === null ? "—" : formatNumber(r.avgScore)}</DataCardField>
                    <DataCardField label="Дээд оноо">{renderTopScore(r.maxScore)}</DataCardField>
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
                    <th className="px-4 py-3 font-medium">Огноо</th>
                    <th className="px-4 py-3 font-medium text-right">Оролцогч</th>
                    <th className="px-4 py-3 font-medium text-right">Дундаж оноо</th>
                    <th className="px-6 py-3 font-medium text-right">Дээд оноо</th>
                  </tr>
                </thead>
                <tbody>
                  {bySession.map((r) => (
                    <tr key={r.sessionId} className="border-b border-border/50 last:border-0">
                      <td className="px-6 py-3 text-foreground">{r.quizTitle}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {r.startedAt ? formatDate(r.startedAt) : "—"}
                      </td>
                      <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.participantCount)}</td>
                      <td className="px-4 py-3 text-right text-foreground">
                        {r.avgScore === null ? "—" : formatNumber(r.avgScore)}
                      </td>
                      <td className="px-6 py-3 text-right">{renderTopScore(r.maxScore)}</td>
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
              <EmptyState title="Өгөгдөл байхгүй" description="Сонгосон хугацаанд уралдаанд оролцсон ажилтан алга." />
            </div>
          ) : (
            <>
              {/* Mobile: карт (<md) */}
              <div className="md:hidden divide-y divide-border">
                {byEmployee.map((r) => (
                  <div key={r.userId} className="p-4">
                    <p className="text-sm font-semibold text-foreground">{r.lastName} {r.firstName}</p>
                    <div className="mt-2 border-t border-border pt-1">
                      <DataCardField label="Сесс">{formatNumber(r.sessionCount)}</DataCardField>
                      <DataCardField label="Дундаж оноо">{r.avgScore === null ? "—" : formatNumber(r.avgScore)}</DataCardField>
                      <DataCardField label="Дээд оноо">{renderTopScore(r.bestScore)}</DataCardField>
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
                      <th className="px-4 py-3 font-medium text-right">Сесс</th>
                      <th className="px-4 py-3 font-medium text-right">Дундаж оноо</th>
                      <th className="px-6 py-3 font-medium text-right">Дээд оноо</th>
                    </tr>
                  </thead>
                  <tbody>
                    {byEmployee.map((r) => (
                      <tr key={r.userId} className="border-b border-border/50 last:border-0">
                        <td className="px-6 py-3 text-foreground">
                          {r.lastName} {r.firstName}
                        </td>
                        <td className="px-4 py-3 text-right text-foreground">{formatNumber(r.sessionCount)}</td>
                        <td className="px-4 py-3 text-right text-foreground">
                          {r.avgScore === null ? "—" : formatNumber(r.avgScore)}
                        </td>
                        <td className="px-6 py-3 text-right">{renderTopScore(r.bestScore)}</td>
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
