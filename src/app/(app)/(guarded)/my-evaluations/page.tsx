import Link from "next/link";
import { ChevronRight, CalendarRange, UserCheck, ArrowUpDown } from "lucide-react";
import { PageHeader, EmptyState, StatusBadge, DataCardField } from "@/components/shared";
import type { StatusVariant } from "@/components/shared";
import { requireSession } from "@/lib/rbac";
import { getMyEvaluationHistory } from "@/server/actions/performance-evaluations";
import { PERF_EVAL_STATUS_LABELS } from "@/db/schema/performance-evaluations";
import { formatDate, formatDateTime } from "@/lib/utils/format";
import { MyEvalTrendChart } from "./_components/MyEvalTrendChart";

const STATUS_VARIANT: Record<string, StatusVariant> = {
  initiated:      "blue",
  self_evaluated: "warning",
  completed:      "success",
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

  const completed          = evals.filter((e) => e.status === "completed");
  const selfEvaluated      = evals.filter((e) => e.selfScore != null);
  const bothScored         = completed.filter((e) => e.selfScore != null && e.finalScore != null);

  const avgFinal =
    completed.length > 0
      ? Math.round(
          (completed.reduce((s, e) => s + (e.finalScore ?? 0), 0) / completed.length) * 10,
        ) / 10
      : null;

  const avgSelf =
    selfEvaluated.length > 0
      ? Math.round(
          (selfEvaluated.reduce((s, e) => s + (e.selfScore ?? 0), 0) / selfEvaluated.length) * 10,
        ) / 10
      : null;

  const gap =
    bothScored.length > 0
      ? Math.round(
          (bothScored.reduce((s, e) => s + (e.selfScore ?? 0) - (e.finalScore ?? 0), 0) /
            bothScored.length) *
            10,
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
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <p className="text-xs text-muted-foreground">Дундаж эцсийн оноо</p>
              <p className="mt-2 text-3xl font-bold text-violet-500">
                {avgFinal != null ? avgFinal : "—"}
              </p>
            </div>
            {/* Өөрийгөө үнэлсэн карт */}
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Өөрийгөө үнэлсэн</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground/60">
                    {selfEvaluated.length} / {evals.length} үнэлгээ
                    {evals.length > 0 && ` (${Math.round((selfEvaluated.length / evals.length) * 100)}%)`}
                  </p>
                  <p className="mt-2 text-3xl font-bold text-indigo-500">
                    {avgSelf != null ? avgSelf : "—"}
                  </p>
                </div>
                <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-500/10">
                  <UserCheck className="h-4.5 w-4.5 text-indigo-500" />
                </div>
              </div>
            </div>
            {/* Өөрийн vs удирдлагын зөрүү карт */}
            <div className="rounded-xl border border-border bg-card p-5 shadow-sm col-span-2 sm:col-span-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-xs text-muted-foreground">Өөрийн vs удирдлагын зөрүү</p>
                  <p className="mt-0.5 text-[10px] text-muted-foreground/60">
                    {gap == null
                      ? "Дуусгасан үнэлгээ байхгүй"
                      : gap > 3
                      ? "Та өөрийгөө өндрөөр үнэлж байна"
                      : gap < -3
                      ? "Та өөрийгөө доогуур үнэлж байна"
                      : "Өөрийн болон удирдлагын оноо нийцтэй"}
                  </p>
                  <p className={`mt-2 text-3xl font-bold ${
                    gap == null
                      ? "text-muted-foreground"
                      : gap > 3
                      ? "text-amber-500"
                      : gap < -3
                      ? "text-blue-500"
                      : "text-emerald-500"
                  }`}>
                    {gap != null ? (gap > 0 ? `+${gap}` : `${gap}`) : "—"}
                  </p>
                </div>
                <div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${
                  gap == null ? "bg-muted" : gap > 3 ? "bg-amber-500/10" : gap < -3 ? "bg-blue-500/10" : "bg-emerald-500/10"
                }`}>
                  <ArrowUpDown className={`h-4.5 w-4.5 ${
                    gap == null ? "text-muted-foreground" : gap > 3 ? "text-amber-500" : gap < -3 ? "text-blue-500" : "text-emerald-500"
                  }`} />
                </div>
              </div>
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
            {/* Mobile: карт (<md) */}
            <div className="md:hidden divide-y divide-border">
              {evals.map((ev) => (
                <Link
                  key={ev.id}
                  href={`/evaluations/${ev.id}`}
                  className="block p-4 transition-colors hover:bg-muted/20"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-foreground">{ev.periodLabel}</p>
                      <p className="text-xs text-muted-foreground">
                        {formatDate(ev.periodStart)} — {formatDate(ev.periodEnd)}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                  </div>
                  <div className="mt-2 border-t border-border pt-1">
                    <DataCardField label="Төлөв">
                      <StatusBadge
                        variant={STATUS_VARIANT[ev.status] ?? "neutral"}
                        label={PERF_EVAL_STATUS_LABELS[ev.status as keyof typeof PERF_EVAL_STATUS_LABELS] ?? ev.status}
                      />
                    </DataCardField>
                    <DataCardField label="Өөрийн оноо">
                      {ev.selfScore != null
                        ? <span className={`font-semibold ${scoreColor(ev.selfScore)}`}>{ev.selfScore}</span>
                        : "—"}
                    </DataCardField>
                    <DataCardField label="Эцсийн оноо">
                      {ev.finalScore != null
                        ? <span className={`font-bold ${scoreColor(ev.finalScore)}`}>{ev.finalScore}</span>
                        : "—"}
                    </DataCardField>
                    <DataCardField label="Үнэлсэн">
                      {ev.evaluatedByLastName && ev.evaluatedByFirstName
                        ? <>{ev.evaluatedByLastName.charAt(0)}.{ev.evaluatedByFirstName}{ev.evaluatedAt && ` · ${formatDateTime(ev.evaluatedAt)}`}</>
                        : "—"}
                    </DataCardField>
                  </div>
                </Link>
              ))}
            </div>

            {/* Хүснэгт (md-с дээш) */}
            <div className="hidden md:block overflow-x-auto">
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
                      <StatusBadge
                        variant={STATUS_VARIANT[ev.status] ?? "neutral"}
                        label={PERF_EVAL_STATUS_LABELS[ev.status as keyof typeof PERF_EVAL_STATUS_LABELS] ?? ev.status}
                      />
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
          </div>
        </>
      )}
    </div>
  );
}
