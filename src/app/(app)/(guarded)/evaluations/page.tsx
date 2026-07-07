import Link from "next/link";
import { TrendingUp, CalendarRange, User, ChevronRight } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/shared";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import { getEvaluations } from "@/server/actions/performance-evaluations";
import { PERF_EVAL_STATUS_LABELS } from "@/db/schema/performance-evaluations";
import { InitiateEvaluationDialog } from "./_components/InitiateEvaluationDialog";
import { getActiveEmployeesForEval } from "@/server/actions/performance-evaluations";
import { formatDate } from "@/lib/utils/format";

const statusColors: Record<string, string> = {
  initiated:      "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  self_evaluated: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  completed:      "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
};

export default async function EvaluationsPage() {
  await requireSession();
  const perms      = await getMyPermissions();
  const canManage  =
    perms.includes("*") ||
    perms.includes("evaluation:manage") ||
    perms.includes("evaluation:manage:unit");

  const [evalsResult, empResult] = await Promise.all([
    getEvaluations(),
    getActiveEmployeesForEval(),
  ]);

  const evalList  = evalsResult.ok ? evalsResult.data : [];
  const employees = empResult.ok  ? empResult.data  : [];

  return (
    <div className="space-y-6">
      <PageHeader
        title="Гүйцэтгэлийн үнэлгээ"
        description="Ажилтнуудын гүйцэтгэлийн үнэлгээний жагсаалт"
        actions={
          canManage ? (
            <InitiateEvaluationDialog employees={employees} />
          ) : null
        }
      />

      {evalList.length === 0 ? (
        <EmptyState
          title="Үнэлгээ байхгүй"
          description={
            canManage
              ? "\"Үнэлгээ эхлүүлэх\" товчийг дарж ажилтны гүйцэтгэлийн үнэлгээг эхлүүлнэ үү."
              : "Танд хамаарах үнэлгээ байхгүй байна."
          }
        />
      ) : (
        <div className="rounded-xl border border-border bg-card shadow-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/40">
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <User className="h-3.5 w-3.5" />
                    Ажилтан
                  </span>
                </th>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground">
                  <span className="flex items-center gap-1.5">
                    <CalendarRange className="h-3.5 w-3.5" />
                    Мөчлөг
                  </span>
                </th>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden md:table-cell">
                  Хугацаа
                </th>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground">
                  Төлөв
                </th>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden lg:table-cell">
                  Эхлүүлсэн
                </th>
                <th className="px-4 py-3 text-left font-semibold text-muted-foreground hidden lg:table-cell">
                  Огноо
                </th>
                <th className="w-8" />
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {evalList.map((ev) => (
                <tr
                  key={ev.id}
                  className="hover:bg-muted/30 transition-colors"
                >
                  <td className="px-4 py-3 font-medium text-foreground">
                    {ev.employeeLastName.charAt(0)}.{ev.employeeFirstName}
                  </td>
                  <td className="px-4 py-3 text-foreground">
                    {ev.periodLabel}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground hidden md:table-cell text-xs">
                    {formatDate(ev.periodStart)} — {formatDate(ev.periodEnd)}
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
                  <td className="px-4 py-3 text-muted-foreground hidden lg:table-cell text-sm">
                    {ev.initiatedByLastName.charAt(0)}.{ev.initiatedByFirstName}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground hidden lg:table-cell text-xs">
                    {formatDate(ev.createdAt)}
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
      )}
    </div>
  );
}
