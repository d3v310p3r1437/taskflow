import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarRange, User2, Clock4 } from "lucide-react";
import { requireSession, getMyPermissions } from "@/lib/rbac";
import { getEvaluationById } from "@/server/actions/performance-evaluations";
import { PERF_EVAL_STATUS_LABELS } from "@/db/schema/performance-evaluations";
import { EvaluationReferenceCards } from "./_components/EvaluationReferenceCards";
import { SelfEvaluationPanel } from "./_components/SelfEvaluationPanel";
import { FinalEvaluationPanel } from "./_components/FinalEvaluationPanel";
import { formatDate } from "@/lib/utils/format";

const statusColors: Record<string, string> = {
  initiated:      "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300",
  self_evaluated: "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-300",
  completed:      "bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-300",
};

export default async function EvaluationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const session    = await requireSession();
  const perms      = await getMyPermissions();
  const canManage  =
    perms.includes("*") ||
    perms.includes("evaluation:manage") ||
    perms.includes("evaluation:manage:unit");

  const { id } = await params;
  const result  = await getEvaluationById(id);
  if (!result.ok) notFound();

  const ev           = result.data;
  const isEmployee   = ev.employeeUserId === session.user.id;
  const employeeName = `${ev.employeeLastName} ${ev.employeeFirstName}`;

  return (
    <div className="space-y-6">
      {/* Back link */}
      {canManage && (
        <div>
          <Link
            href="/evaluations"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors"
          >
            <ArrowLeft className="h-4 w-4" />
            Буцах
          </Link>
        </div>
      )}

      {/* Header card */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <h1 className="text-lg font-bold text-foreground">{employeeName}</h1>
            <p className="text-sm text-muted-foreground">{ev.periodLabel}</p>
          </div>
          <span
            className={`inline-flex items-center rounded-full px-3 py-1 text-xs font-semibold ${
              statusColors[ev.status] ?? "bg-muted text-muted-foreground"
            }`}
          >
            {PERF_EVAL_STATUS_LABELS[ev.status as keyof typeof PERF_EVAL_STATUS_LABELS] ?? ev.status}
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <CalendarRange className="h-3 w-3" />
              Эхлэх огноо
            </p>
            <p className="font-medium text-foreground">{formatDate(ev.periodStart)}</p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <CalendarRange className="h-3 w-3" />
              Дуусах огноо
            </p>
            <p className="font-medium text-foreground">{formatDate(ev.periodEnd)}</p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <User2 className="h-3 w-3" />
              Эхлүүлсэн
            </p>
            <p className="font-medium text-foreground">
              {ev.initiatedByLastName.charAt(0)}.{ev.initiatedByFirstName}
            </p>
          </div>
          <div className="space-y-0.5">
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Clock4 className="h-3 w-3" />
              Огноо
            </p>
            <p className="font-medium text-foreground">{formatDate(ev.createdAt)}</p>
          </div>
        </div>

        {/* Дууссан бол эцсийн оноо header-т товч харуулна */}
        {ev.status === "completed" && ev.finalScore !== null && (
          <div className="flex items-center gap-2 pt-1 border-t border-border">
            <span className="text-xs text-muted-foreground">Эцсийн оноо:</span>
            <span className="text-sm font-bold text-foreground">
              {ev.finalScore} / 100
            </span>
            <ScoreLabel score={ev.finalScore} />
          </div>
        )}
      </div>

      {/* Автомат лавлагаа */}
      <EvaluationReferenceCards refs={ev.references} />

      {/* Ажилтны өөрийн үнэлгээний хэсэг */}
      {isEmployee && (
        <SelfEvaluationPanel
          evaluation={{
            id:              ev.id,
            status:          ev.status,
            selfScore:       ev.selfScore,
            selfComment:     ev.selfComment,
            selfEvaluatedAt: ev.selfEvaluatedAt,
          }}
        />
      )}

      {/* Удирдлагын эцсийн үнэлгээний хэсэг — өөрийн үнэлгээ дээр харагдахгүй */}
      {canManage && !isEmployee && (
        <FinalEvaluationPanel
          evaluation={{
            id:                   ev.id,
            status:               ev.status,
            selfScore:            ev.selfScore,
            selfComment:          ev.selfComment,
            selfEvaluatedAt:      ev.selfEvaluatedAt,
            finalScore:           ev.finalScore,
            finalComment:         ev.finalComment,
            evaluatedByLastName:  ev.evaluatedByLastName,
            evaluatedByFirstName: ev.evaluatedByFirstName,
            evaluatedAt:          ev.evaluatedAt,
          }}
        />
      )}
    </div>
  );
}

function ScoreLabel({ score }: { score: number }) {
  const label =
    score >= 90 ? { text: "Маш сайн", cls: "text-green-600 dark:text-green-400" } :
    score >= 70 ? { text: "Сайн",     cls: "text-amber-600 dark:text-amber-400" } :
    score >= 50 ? { text: "Дундаж",   cls: "text-orange-600 dark:text-orange-400" } :
                  { text: "Хангалтгүй", cls: "text-red-600 dark:text-red-400" };
  return (
    <span className={`text-xs font-semibold ${label.cls}`}>{label.text}</span>
  );
}
