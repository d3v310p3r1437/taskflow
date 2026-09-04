"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Globe, Lock, Trash2, Eye, Pencil, EyeOff, AlertCircle, BarChart3,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataCardField } from "@/components/shared";
import { publishSurvey, closeSurvey, deleteSurveyDraft } from "@/server/actions/survey";
import {
  SURVEY_STATUS_LABELS, SURVEY_AUDIENCE_LABELS,
  type SurveyStatus, type SurveyAudienceType,
} from "@/db/schema/survey";
import { formatDate } from "@/lib/utils/format";
import type { SurveyListItem } from "@/server/actions/survey";

const STATUS_VARIANT: Record<SurveyStatus, "neutral" | "success" | "info"> = {
  draft:     "neutral",
  published: "success",
  closed:    "info",
};

interface Props {
  surveys: SurveyListItem[];
}

export function SurveyManageClient({ surveys }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmPublish, setConfirmPublish] = useState<string | null>(null);
  const [confirmClose, setConfirmClose]     = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete]   = useState<string | null>(null);

  function refresh() { router.refresh(); }

  function handlePublish(id: string) {
    start(async () => {
      const res = await publishSurvey(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Судалгаа нийтлэгдлээ.");
      setConfirmPublish(null);
      refresh();
    });
  }

  function handleClose(id: string) {
    start(async () => {
      const res = await closeSurvey(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Судалгаа хаагдлаа.");
      setConfirmClose(null);
      refresh();
    });
  }

  function handleDelete(id: string) {
    start(async () => {
      const res = await deleteSurveyDraft(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Ноорог устгагдлаа.");
      setConfirmDelete(null);
      refresh();
    });
  }

  // Нэр нууц / заавал badge, үйлдэл — хүснэгт ба картад ижил.
  function renderSurveyBadges(s: SurveyListItem) {
    if (!s.isAnonymous && !s.isMandatory) return null;
    return (
      <div className="flex flex-wrap items-center gap-1.5">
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
    );
  }

  function renderSurveyActions(s: SurveyListItem) {
    return (
      <>
        <button
          onClick={() => router.push(`/surveys/manage/${s.id}`)}
          title="Дэлгэрэнгүй"
          className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        {s.status !== "draft" && (
          <button
            onClick={() => router.push(`/surveys/manage/${s.id}/report`)}
            title="Тайлан"
            className="rounded p-1.5 text-muted-foreground hover:text-primary hover:bg-muted transition-colors"
          >
            <BarChart3 className="h-3.5 w-3.5" />
          </button>
        )}
        {s.status === "draft" && (
          <>
            <button
              onClick={() => router.push(`/surveys/manage/${s.id}/edit`)}
              title="Засах"
              className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setConfirmPublish(s.id)}
              disabled={isPending}
              title="Нийтлэх"
              className="rounded p-1.5 text-muted-foreground hover:text-green-600 hover:bg-muted transition-colors disabled:opacity-50"
            >
              <Globe className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setConfirmDelete(s.id)}
              disabled={isPending}
              title="Устгах"
              className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-muted transition-colors disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        {s.status === "published" && (
          <button
            onClick={() => setConfirmClose(s.id)}
            disabled={isPending}
            title="Хаах"
            className="rounded p-1.5 text-muted-foreground hover:text-amber-600 hover:bg-muted transition-colors disabled:opacity-50"
          >
            <Lock className="h-3.5 w-3.5" />
          </button>
        )}
      </>
    );
  }

  if (surveys.length === 0) {
    return (
      <EmptyState
        title="Судалгаа байхгүй байна"
        description="Шинэ судалгаа үүсгэж эхэлнэ үү."
      />
    );
  }

  return (
    <>
      <div className="rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        {/* Mobile: карт (<md) */}
        <div className="md:hidden divide-y divide-border">
          {surveys.map((s) => (
            <div key={s.id} className="p-4">
              {renderSurveyBadges(s)}
              <p className="mt-0.5 line-clamp-2 text-sm font-semibold leading-snug text-foreground">{s.title}</p>
              {s.description && (
                <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{s.description}</p>
              )}
              <div className="mt-2 border-t border-border pt-1">
                <DataCardField label="Хүрээ">{SURVEY_AUDIENCE_LABELS[s.audienceType as SurveyAudienceType]}</DataCardField>
                <DataCardField label="Хугацаа">
                  {!s.opensAt && !s.closesAt
                    ? "Хугацаагүй"
                    : <>{s.opensAt ? formatDate(s.opensAt) : "…"} – {s.closesAt ? formatDate(s.closesAt) : "…"}</>}
                </DataCardField>
                <DataCardField label="Асуулт">{s.questionCount} асуулт</DataCardField>
                <DataCardField label="Төлөв">
                  <StatusBadge
                    variant={STATUS_VARIANT[s.status as SurveyStatus]}
                    label={SURVEY_STATUS_LABELS[s.status as SurveyStatus]}
                    dot
                  />
                </DataCardField>
              </div>
              <div className="mt-2 flex flex-wrap items-center justify-end gap-1 border-t border-border pt-2">
                {renderSurveyActions(s)}
              </div>
            </div>
          ))}
        </div>

        {/* Хүснэгт (md-с дээш) */}
        <div className="hidden md:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Судалгаа</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground hidden md:table-cell">Хүрээ</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground hidden lg:table-cell">Хугацаа</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Асуулт</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Төлөв</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">Үйлдэл</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {surveys.map((s) => (
              <tr key={s.id} className="hover:bg-muted/20 transition-colors">
                <td className="px-4 py-3 max-w-xs">
                  <div className="mb-0.5">{renderSurveyBadges(s)}</div>
                  <p className="font-medium text-foreground line-clamp-2 leading-snug">{s.title}</p>
                  {s.description && (
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{s.description}</p>
                  )}
                </td>
                <td className="px-4 py-3 text-center hidden md:table-cell">
                  <span className="text-xs text-muted-foreground">
                    {SURVEY_AUDIENCE_LABELS[s.audienceType as SurveyAudienceType]}
                  </span>
                </td>
                <td className="px-4 py-3 text-center hidden lg:table-cell">
                  <span className="text-xs text-muted-foreground">
                    {!s.opensAt && !s.closesAt
                      ? "Хугацаагүй"
                      : <>{s.opensAt ? formatDate(s.opensAt) : "…"} –<br />{s.closesAt ? formatDate(s.closesAt) : "…"}</>}
                  </span>
                </td>
                <td className="px-4 py-3 text-center">
                  <span className="flex items-center justify-center gap-1 text-xs text-foreground font-medium">
                    {s.questionCount} асуулт
                  </span>
                </td>
                <td className="px-4 py-3 text-center">
                  <StatusBadge
                    variant={STATUS_VARIANT[s.status as SurveyStatus]}
                    label={SURVEY_STATUS_LABELS[s.status as SurveyStatus]}
                    dot
                  />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {renderSurveyActions(s)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        </div>
      </div>

      <ConfirmDialog
        open={!!confirmPublish}
        onOpenChange={(v) => !v && setConfirmPublish(null)}
        title="Судалгаа нийтлэх үү?"
        description="Нийтэлсний дараа ажилтнууд судалгаанд оролцож эхэлж болно. Нийтэлсний дараа асуулт өөрчлөх боломжгүй."
        confirmLabel="Нийтлэх"
        onConfirm={async () => { if (confirmPublish) await handlePublish(confirmPublish); }}
      />

      <ConfirmDialog
        open={!!confirmClose}
        onOpenChange={(v) => !v && setConfirmClose(null)}
        title="Судалгаа хаах уу?"
        description="Хаасны дараа ажилтнууд дахин хариулж чадахгүй болно."
        confirmLabel="Хаах"
        variant="destructive"
        onConfirm={async () => { if (confirmClose) await handleClose(confirmClose); }}
      />

      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(v) => !v && setConfirmDelete(null)}
        title="Ноорог устгах уу?"
        description="Энэ үйлдлийг буцаах боломжгүй. Зөвхөн ноорог төлөвтэй судалгааг устгах боломжтой."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => { if (confirmDelete) await handleDelete(confirmDelete); }}
      />
    </>
  );
}
