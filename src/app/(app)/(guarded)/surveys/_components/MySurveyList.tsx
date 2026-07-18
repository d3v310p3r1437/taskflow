import Link from "next/link";
import {
  ClipboardList, EyeOff, AlertCircle, CheckCircle2, Clock, ArrowRight, Pencil,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { formatDate } from "@/lib/utils/format";
import type { MySurveyItem } from "@/server/actions/survey-take";

interface Props {
  surveys: MySurveyItem[];
}

function SurveyCard({ s }: { s: MySurveyItem }) {
  const canRespond = s.windowOpen;

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-1.5 mb-1">
            {s.isAnonymous && (
              <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                <EyeOff className="h-2.5 w-2.5" />
                Нэр нууц
              </span>
            )}
            {s.isMandatory && (
              <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
                <AlertCircle className="h-2.5 w-2.5" />
                Заавал
              </span>
            )}
          </div>
          <h3 className="font-semibold text-foreground leading-snug line-clamp-2">{s.title}</h3>
          {s.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{s.description}</p>
          )}
        </div>
        {s.responded
          ? <StatusBadge variant="success" label="Хариулсан" dot />
          : s.isMandatory
            ? <StatusBadge variant="warning" label="Хариулаагүй" dot />
            : <StatusBadge variant="neutral" label="Хариулаагүй" />}
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <ClipboardList className="h-3.5 w-3.5" />
          {s.questionCount} асуулт
        </span>
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {!s.opensAt && !s.closesAt
            ? "Хугацаагүй"
            : `${s.opensAt ? formatDate(s.opensAt) : "…"} – ${s.closesAt ? formatDate(s.closesAt) : "…"}`}
        </span>
      </div>

      <div className="flex gap-2 mt-auto">
        {canRespond ? (
          <Link
            href={`/surveys/${s.id}/respond`}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            {s.responded ? <><Pencil className="h-4 w-4" />Хариулт засах</> : <>Хариулах<ArrowRight className="h-4 w-4" /></>}
          </Link>
        ) : s.notStarted ? (
          <span className="text-xs text-muted-foreground">Эхлэх хугацаа болоогүй</span>
        ) : s.responded ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-green-600 dark:text-green-400">
            <CheckCircle2 className="h-3.5 w-3.5" />
            Хариулсан (хугацаа дууссан)
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">Хугацаа дууссан</span>
        )}
      </div>
    </div>
  );
}

export function MySurveyList({ surveys }: Props) {
  if (surveys.length === 0) {
    return (
      <EmptyState
        title="Судалгаа байхгүй байна"
        description="Танд одоогоор оногдсон судалгаа алга."
      />
    );
  }

  const active    = surveys.filter((s) => s.windowOpen && !s.responded);
  const answered  = surveys.filter((s) => s.responded);
  const upcoming  = surveys.filter((s) => s.notStarted && !s.responded);
  const closed    = surveys.filter((s) => s.closed && !s.responded);

  const section = (title: string, list: MySurveyItem[]) =>
    list.length > 0 && (
      <section>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3">{title}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {list.map((s) => <SurveyCard key={s.id} s={s} />)}
        </div>
      </section>
    );

  return (
    <div className="space-y-8">
      {section("Хариулах судалгаа", active)}
      {section("Эхлээгүй", upcoming)}
      {section("Хариулсан", answered)}
      {section("Хугацаа дууссан", closed)}
    </div>
  );
}
