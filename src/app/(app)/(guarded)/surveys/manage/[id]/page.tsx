import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { Pencil, EyeOff, AlertCircle } from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { requirePermission } from "@/lib/rbac";
import { getSurveyDetail } from "@/server/actions/survey";
import {
  SURVEY_STATUS_LABELS, SURVEY_AUDIENCE_LABELS, SURVEY_QUESTION_TYPE_LABELS,
  type SurveyStatus, type SurveyAudienceType,
} from "@/db/schema/survey";
import { formatDateTime } from "@/lib/utils/format";

export const metadata = { title: "Судалгааны дэлгэрэнгүй" };

const STATUS_VARIANT: Record<SurveyStatus, "neutral" | "success" | "info"> = {
  draft:     "neutral",
  published: "success",
  closed:    "info",
};

export default async function SurveyDetailPage({ params }: { params: Promise<{ id: string }> }) {
  try {
    await requirePermission("survey:manage");
  } catch {
    redirect("/forbidden");
  }

  const { id } = await params;
  const res = await getSurveyDetail(id);
  if (!res.ok) notFound();
  const s = res.data;

  return (
    <div className="space-y-6">
      <PageHeader
        title={s.title}
        description={s.description ?? undefined}
        actions={
          s.status === "draft" ? (
            <Link
              href={`/surveys/manage/${s.id}/edit`}
              className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              <Pencil className="h-4 w-4" />
              Засах
            </Link>
          ) : undefined
        }
      />

      {/* Meta */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge
            variant={STATUS_VARIANT[s.status as SurveyStatus]}
            label={SURVEY_STATUS_LABELS[s.status as SurveyStatus]}
            dot
          />
          {s.isAnonymous && (
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <EyeOff className="h-2.5 w-2.5" /> Нэр нууц
            </span>
          )}
          {s.isMandatory && (
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              <AlertCircle className="h-2.5 w-2.5" /> Заавал
            </span>
          )}
        </div>
        <dl className="grid grid-cols-2 gap-4 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-xs text-muted-foreground">Хамрах хүрээ</dt>
            <dd className="text-foreground">{SURVEY_AUDIENCE_LABELS[s.audienceType as SurveyAudienceType]}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Нээх хугацаа</dt>
            <dd className="text-foreground">{s.opensAt ? formatDateTime(s.opensAt) : "Хугацаагүй"}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Хаах хугацаа</dt>
            <dd className="text-foreground">{s.closesAt ? formatDateTime(s.closesAt) : "Хугацаагүй"}</dd>
          </div>
        </dl>
      </section>

      {/* Questions */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Асуултууд ({s.questions.length})</h2>
        <ol className="space-y-4">
          {s.questions.map((q, i) => (
            <li key={q.id} className="rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex items-start gap-2">
                <span className="text-sm font-semibold text-muted-foreground">{i + 1}.</span>
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-sm font-medium text-foreground">{q.text}</p>
                    <span className="rounded bg-primary/10 px-1.5 py-0.5 text-xs font-medium text-primary">
                      {SURVEY_QUESTION_TYPE_LABELS[q.type]}
                    </span>
                    {q.isRequired && (
                      <span className="text-xs text-destructive">Заавал</span>
                    )}
                  </div>

                  {(q.type === "single" || q.type === "multiple") && (
                    <ul className="space-y-1">
                      {q.options.map((o) => (
                        <li key={o.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                          <span className="h-1.5 w-1.5 rounded-full bg-muted-foreground/50" />
                          {o.text}
                        </li>
                      ))}
                    </ul>
                  )}

                  {q.type === "likert" && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs text-muted-foreground">{q.likertMinLabel}</span>
                      {Array.from({ length: q.likertPoints ?? 0 }).map((_, k) => (
                        <span key={k} className="flex h-6 w-6 items-center justify-center rounded-full border border-border text-xs text-muted-foreground">
                          {k + 1}
                        </span>
                      ))}
                      <span className="text-xs text-muted-foreground">{q.likertMaxLabel}</span>
                    </div>
                  )}

                  {q.type === "text" && (
                    <p className="text-xs text-muted-foreground italic">Чөлөөт текст хариулт</p>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
