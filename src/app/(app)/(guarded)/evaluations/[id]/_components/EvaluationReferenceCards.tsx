import { CheckSquare, Presentation, Clock, ClipboardList, GraduationCap, Target, Goal, Info } from "lucide-react";
import type { EvaluationReferences } from "@/server/actions/performance-evaluations";

const OKR_STATUS: Record<string, { label: string; className: string }> = {
  achieved:  { label: "Биелсэн",    className: "bg-green-100 text-green-700 dark:bg-green-950/50 dark:text-green-400" },
  active:    { label: "Идэвхтэй",   className: "bg-muted text-muted-foreground" },
  cancelled: { label: "Цуцлагдсан", className: "bg-muted text-muted-foreground line-through" },
};

function kpiGradeClass(grade: "green" | "amber" | "red" | null): string {
  if (grade === "green") return "text-green-600 dark:text-green-400";
  if (grade === "amber") return "text-amber-600 dark:text-amber-400";
  if (grade === "red")   return "text-red-600 dark:text-red-400";
  return "text-muted-foreground";
}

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
  const { tasks, meetingTargets, schedule, serviceRequests, quiz, kpi, okr } = refs;

  return (
    <section className="space-y-3">
      <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
        Автомат лавлагаа
      </h3>
      <p className="text-xs text-muted-foreground -mt-1">
        Эдгээр тоо нь зөвхөн лавлагаа бөгөөд эцсийн үнэлгээний оноонд автоматаар нөлөөлөхгүй.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-5 gap-4">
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

        {/* 4. Үйлчилгээний хүсэлт */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <ClipboardList className="h-4 w-4 text-orange-500" />
            Үйлчилгээний хүсэлт
          </div>
          <div className="space-y-2">
            {/* Timestamp-based: бодит ажлын хэмжээ */}
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground" title="Тухайн хугацаанд дуусгасан (дуусгасан огноогоор)">
                Гүйцэтгэсэн ↗
              </span>
              <span className="text-sm font-semibold text-foreground">
                {serviceRequests.completedCount} ш
              </span>
            </div>
            {serviceRequests.rejectedCount > 0 && (
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground" title="Тухайн хугацаанд татгалзсан (татгалзсан огноогоор)">
                  Татгалзсан ↗
                </span>
                <span className="text-sm font-semibold text-red-600 dark:text-red-400">
                  {serviceRequests.rejectedCount} ш
                </span>
              </div>
            )}
            {/* Cohort: тухайн хугацаанд ирсэн хүсэлтүүд */}
            <div className="border-t border-border pt-2 space-y-1.5">
              <p className="text-[10px] text-muted-foreground leading-tight">
                Тухайн хугацаанд ирсэн хүсэлт:
              </p>
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Ирсэн</span>
                <span className="text-sm font-semibold text-foreground">
                  {serviceRequests.receivedCount} ш
                </span>
              </div>
              {serviceRequests.inProgressCount > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">Дуусаагүй</span>
                  <span className="text-sm font-semibold text-amber-600 dark:text-amber-400">
                    {serviceRequests.inProgressCount} ш
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between">
                <span className="text-xs text-muted-foreground">Шийдвэрлэлт%</span>
                {serviceRequests.completionRate === null ? (
                  <span className="text-xs text-muted-foreground">—</span>
                ) : (
                  <span
                    className={`text-sm font-bold ${
                      serviceRequests.completionRate >= 90
                        ? "text-green-600 dark:text-green-400"
                        : serviceRequests.completionRate >= 70
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {serviceRequests.completionRate.toFixed(1)}%
                  </span>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* 5. Тест (зөвхөн энгийн — уралдаан хамаарахгүй) */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <GraduationCap className="h-4 w-4 text-sky-500" />
            Тест
          </div>
          <p className="text-[10px] text-muted-foreground leading-tight">
            Зөвхөн энгийн тест. Оролдлогоос дээд %-ийг тооцов.
          </p>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Өгсөн тест</span>
              <span className="text-sm font-semibold text-foreground">
                {quiz.quizCount} ш
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Тэнцсэн</span>
              <span className="text-sm font-semibold text-foreground">
                {quiz.passedCount} ш
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Дундаж</span>
              {quiz.quizCount === 0 || quiz.avgScorePct === null ? (
                <span className="text-xs text-muted-foreground">—</span>
              ) : (
                <div className="flex flex-col items-end">
                  {/* Шкал: 0–100% — тодорхой label */}
                  <span
                    className={`text-sm font-bold ${
                      quiz.avgScorePct >= 90
                        ? "text-green-600 dark:text-green-400"
                        : quiz.avgScorePct >= 70
                        ? "text-amber-600 dark:text-amber-400"
                        : "text-red-600 dark:text-red-400"
                    }`}
                  >
                    {quiz.avgScorePct.toFixed(1)}%
                  </span>
                  <span className="text-xs text-muted-foreground">дундаж {quiz.avgScorePct.toFixed(1)}%</span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* 6. KPI — нийт биелэлт */}
        <div className="rounded-xl border border-border bg-card p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Target className="h-4 w-4 text-primary" />
            KPI
          </div>
          <p className="text-[10px] text-muted-foreground leading-tight">
            Хамаарах KPI-н жинтэй дундаж биелэлт.
          </p>
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">KPI тоо</span>
              <span className="text-sm font-semibold text-foreground">{kpi.kpiCount} ш</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-xs text-muted-foreground">Нийт биелэлт</span>
              {kpi.kpiCount === 0 || kpi.totalScore === null ? (
                <span className="text-xs text-muted-foreground">—</span>
              ) : (
                <span className={`text-sm font-bold ${kpiGradeClass(kpi.grade)}`}>
                  {kpi.totalScore.toFixed(1)}%
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 7. OKR — ЗӨВХӨН хэлэлцүүлгийн контекст (оноонд НӨЛӨӨЛӨХГҮЙ) */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Goal className="h-4 w-4 text-indigo-500" />
            OKR зорилго
          </div>
          <span
            className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-400"
            title="OKR нь эрмэлзэх зорилго тул ахиц нь эцсийн оноонд огт нөлөөлөхгүй. Зөвхөн хэлэлцүүлгийн лавлагаа."
          >
            <Info className="h-3 w-3" />
            Хэлэлцүүлгийн контекст — оноонд нөлөөлөхгүй
          </span>
        </div>

        {okr.objectiveCount === 0 ? (
          <p className="text-xs text-muted-foreground">
            Энэ хугацаанд хамаарах ажилтны зорилго алга.
          </p>
        ) : (
          <>
            <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
              <div className="rounded-lg bg-muted/50 p-3 space-y-0.5">
                <div className="text-xs text-muted-foreground">Зорилго</div>
                <div className="text-lg font-bold text-foreground">{okr.objectiveCount} ш</div>
              </div>
              <div className="rounded-lg bg-muted/50 p-3 space-y-0.5">
                <div className="text-xs text-muted-foreground">Биелсэн</div>
                <div className="text-lg font-bold text-foreground">{okr.achievedCount} ш</div>
              </div>
              <div className="rounded-lg bg-muted/50 p-3 space-y-0.5">
                <div className="text-xs text-muted-foreground">Дундаж ахиц</div>
                <div className="text-lg font-bold text-indigo-600 dark:text-indigo-400">
                  {okr.avgProgress === null ? "—" : `${okr.avgProgress}%`}
                </div>
              </div>
            </div>

            <ul className="divide-y divide-border rounded-lg border border-border">
              {okr.objectives.map((o) => {
                const s = OKR_STATUS[o.status] ?? OKR_STATUS.active;
                return (
                  <li key={o.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-xs text-foreground">{o.title}</span>
                      <span className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-medium ${s.className}`}>
                        {s.label}
                      </span>
                    </div>
                    <span className="shrink-0 text-xs font-semibold text-muted-foreground">
                      {o.progress === null ? "—" : `${o.progress}%`}
                    </span>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}
