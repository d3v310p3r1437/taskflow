import Link from "next/link";
import { ChevronRight, CalendarRange } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/shared";
import { requireSession } from "@/lib/rbac";
import { getMyEvaluationHistory } from "@/server/actions/performance-evaluations";
import { PERF_EVAL_STATUS_LABELS } from "@/db/schema/performance-evaluations";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { MyEvalTrendChart } from "./_components/MyEvalTrendChart";

const statusColors: Record<string, string> = {
  initiated:      "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  self_evaluated: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  completed:      "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
};

function scoreColor(score: number) {
  if (score >= 90) return "text-emerald-600 dark:text-emerald-400";
  if (score >= 80) return "text-green-600 dark:text-green-400";
  if (score >= 70) return "text-amber-600 dark:text-amber-400";
  if (score >= 60) return "text-orange-600 dark:text-orange-400";
  return "text-red-600 dark:text-red-400";
}

export default async function MyEvaluationsPage() {
  await requireSession();
  const result = await getMyEvaluationHistory();
  const evals  = result.ok ? result.data : [];

  const completed   = evals.filter((e) => e.status === "completed");
  const avgFinal    =
    completed.length > 0
      ? Math.round(
          (completed.reduce((s, e) => s + (e.finalScore ?? 0), 0) / completed.length) * 10,
        ) / 10
      : null;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Миний үнэлгээний түүх"
        description="Таны гүйцэтгэлийн үнэлгээний бүрэн жагсаалт"
      />

      {evals.length === 0 ? (
        <EmptyState
          title="Үнэлгээ байхгүй"
          description="Танд ямар нэг гүйцэтгэлийн үнэлгээ байхгүй байна."
        />
      ) : (
        <>
          {/* Хураангуй картууд */}
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <p className="text-xs text-muted-foreground">Нийт үнэлгээ</p>
              <p className="mt-2 text-3xl font-bold text-blue-500">{evals.length}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <p className="text-xs text-muted-foreground">Дууссан</p>
              <p className="mt-2 text-3xl font-bold text-emerald-500">{completed.length}</p>
            </div>
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm col-span-2 sm:col-span-1">
              <p className="text-xs text-muted-foreground">Дундаж эцсийн оноо</p>
              <p className="mt-2 text-3xl font-bold text-violet-500">
                {avgFinal != null ? avgFinal : "—"}
              </p>
            </div>
          </div>

          {/* Чиг хандлага */}
          <div className="rounded-xl border border-border bg-card p-6 shadow-sm">
            <h3 className="mb-1 text-sm font-semibold text-foreground">Оноо чиг хандлага</h3>
            <p className="mb-4 text-xs text-muted-foreground">
              Мөчлөг тус бүрийн өөрийн оноо ба эцсийн оноо.
            </p>
            <MyEvalTrendChart evals={evals} />
          </div>

          {/* Дэлгэрэнгүй жагсаалт */}
          <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/40">
                  <th className="px-4 py-3 text-left font-semibold text-muted-foreground">
                    <span className="flex items-center gap-1.5">
                      <CalendarRange className="h-3.5 w-3.5" />
                      Мөчлөг
                    </span>
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-muted-foreground">
                    Төлөв
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden sm:table-cell">
                    Өөрийн оноо
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-muted-foreground">
                    Эцсийн оноо
                  </th>
                  <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden md:table-cell">
                    Үнэлсэн
                  </th>
                  <th className="w-8" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {evals.map((ev) => (
                  <tr key={ev.id} className="hover:bg-muted/30 transition-colors">
                    <td className="px-4 py-3 font-medium text-foreground">
                      {ev.periodLabel}
                      <span className="block text-xs text-muted-foreground font-normal">
                        {formatDate(ev.periodStart)} — {formatDate(ev.periodEnd)}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          statusColors[ev.status] ?? "bg-muted text-muted-foreground"
                        }`}
                      >
                        {PERF_EVAL_STATUS_LABELS[ev.status as keyof typeof PERF_EVAL_STATUS_LABELS] ?? ev.status}
                      </span>
                    </td>
                    <td className="px-4 py-3 hidden sm:table-cell">
                      {ev.selfScore != null ? (
                        <span className={`font-semibold ${scoreColor(ev.selfScore)}`}>
                          {ev.selfScore}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {ev.finalScore != null ? (
                        <span className={`font-bold text-base ${scoreColor(ev.finalScore)}`}>
                          {ev.finalScore}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground text-xs hidden md:table-cell">
                      {ev.evaluatedByLastName && ev.evaluatedByFirstName ? (
                        <>
                          {ev.evaluatedByLastName.charAt(0)}.{ev.evaluatedByFirstName}
                          {ev.evaluatedAt && (
                            <span className="block">{formatDateTime(ev.evaluatedAt)}</span>
                          )}
                        </>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/evaluations/${ev.id}`}
                        className="flex items-center text-muted-foreground hover:text-foreground transition-colors"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
