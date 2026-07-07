import { CheckSquare, Presentation, Clock } from "lucide-react";
import type { EvaluationReferences } from "@/server/actions/performance-evaluations";

function Star({ filled }: { filled: boolean }) {
  return (
    <span className={filled ? "text-amber-400" : "text-muted-foreground/30"}>★</span>
  );
}

function StarRow({ rating }: { rating: number }) {
  return (
    <span className="text-lg leading-none" aria-label={`${rating} / 5 одоор`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star key={i} filled={i <= Math.round(rating)} />
      ))}
    </span>
  );
}

interface Props {
  refs: EvaluationReferences;
}

export function EvaluationReferenceCards({ refs }: Props) {
  const { tasks, meetingTargets, schedule } = refs;

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
        Автомат лавлагаа
      </h3>
      <p className="text-xs text-muted-foreground -mt-1">
        Эдгээр тоо нь зөвхөн лавлагаа бөгөөд эцсийн үнэлгээний оноонд автоматаар нөлөөлөхгүй.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {/* 1. Даалгавар */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <CheckSquare className="h-4 w-4 text-blue-500" />
            Даалгавар
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Хаагдсан</span>
              <span className="text-sm font-semibold text-foreground">
                {tasks.closedCount} ш
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Дундаж</span>
              <div className="flex flex-col items-end">
                {tasks.closedCount === 0 || tasks.avgStarRating === null ? (
                  <span className="text-xs text-muted-foreground">—</span>
                ) : (
                  <>
                    {/* Шкал: 1–5 одоор — тодорхой label */}
                    <StarRow rating={tasks.avgStarRating} />
                    <span className="text-xs text-muted-foreground">
                      дундаж {tasks.avgStarRating.toFixed(1)}/5
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 2. Хурлын үүрэг */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Presentation className="h-4 w-4 text-violet-500" />
            Хурлын үүрэг
          </div>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Үнэлэгдсэн</span>
              <span className="text-sm font-semibold text-foreground">
                {meetingTargets.evaluatedCount} ш
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Дундаж</span>
              {meetingTargets.evaluatedCount === 0 || meetingTargets.avgScore === null ? (
                <span className="text-xs text-muted-foreground">—</span>
              ) : (
                <div className="flex flex-col items-end">
                  {/* Шкал: 0–100% — тодорхой label */}
                  <span
                    className={`text-sm font-bold ${
                      meetingTargets.avgScore >= 90
                        ? "text-green-600 dark:text-green-400"
                        : meetingTargets.avgScore >= 70
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {meetingTargets.avgScore.toFixed(1)}%
                  </span>
                  <span className="text-xs text-muted-foreground">дундаж {meetingTargets.avgScore.toFixed(1)}%</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 3. Ажлын хуваарь */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Clock className="h-4 w-4 text-emerald-500" />
            Ажлын хуваарь
          </div>
          <p className="text-[10px] text-muted-foreground leading-tight">
            Цагийн хуваарьт бүртгэлтэй ажлын өдрүүд (sparse)
          </p>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Ажлын өдөр</span>
              <span className="text-sm font-semibold text-foreground">
                {schedule.workDayCount} өдөр
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Нийт цаг</span>
              <span className="text-sm font-semibold text-foreground">
                {schedule.totalWorkHours.toFixed(1)} ц
              </span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
