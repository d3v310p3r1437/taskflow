"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Globe, Lock, Trash2, Eye, Users, Zap, Radio, GraduationCap, ShieldCheck,
} from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { DataCardField } from "@/components/shared";
import { publishQuiz, closeQuiz, deleteQuizDraft } from "@/server/actions/quiz";
import {
  QUIZ_STATUS_LABELS, QUIZ_AUDIENCE_LABELS,
  type QuizStatus, type QuizAudienceType,
} from "@/db/schema/quiz";
import { formatDate } from "@/lib/utils/format";
import type { QuizListItem } from "@/server/actions/quiz";

const STATUS_VARIANT: Record<QuizStatus, "neutral" | "success" | "info"> = {
  draft:     "neutral",
  published: "success",
  closed:    "info",
};

// Live-quiz badge is driven by the SESSION lifecycle, not quiz.status.
const LIVE_SESSION_BADGE: Record<string, { label: string; variant: "neutral" | "info" | "warning" }> = {
  lobby:           { label: "Хүлээж байна",  variant: "warning" },
  active:          { label: "Явагдаж байна", variant: "info" },
  question_result: { label: "Явагдаж байна", variant: "info" },
  finished:        { label: "Дууссан",       variant: "neutral" },
};

// A published live quiz shows its session state; draft/closed keep the quiz status.
function StatusCell({ q }: { q: QuizListItem }) {
  if (q.mode === "live" && q.status === "published") {
    const b = q.liveSessionStatus
      ? LIVE_SESSION_BADGE[q.liveSessionStatus] ?? { label: "Үүсээгүй", variant: "neutral" as const }
      : { label: "Үүсээгүй", variant: "neutral" as const };
    return <StatusBadge variant={b.variant} label={b.label} dot />;
  }
  return (
    <StatusBadge
      variant={STATUS_VARIANT[q.status as QuizStatus]}
      label={QUIZ_STATUS_LABELS[q.status as QuizStatus]}
      dot
    />
  );
}

function renderModeBadges(q: QuizListItem) {
  return (
    <>
      {q.mode === "live" && (
        <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400">
          <Zap className="h-2.5 w-2.5" />
          Уралдаан
        </span>
      )}
      {q.mode === "practice" && (
        <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
          <GraduationCap className="h-2.5 w-2.5" />
          Дадлага
        </span>
      )}
      {q.mode === "compliance" && (
        <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
          <ShieldCheck className="h-2.5 w-2.5" />
          Заавал
        </span>
      )}
      {q.activeSessionId && (
        <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-green-100 text-green-700 dark:bg-green-900/30 dark:text-green-400">
          <Radio className="h-2.5 w-2.5" />
          Идэвхтэй
        </span>
      )}
    </>
  );
}

function quizMetaText(q: QuizListItem) {
  return q.mode === "live"
    ? "Уралдааны горим"
    : q.mode === "practice"
      ? "Дадлагын горим · хязгааргүй"
      : q.mode === "compliance"
        ? `Заавал · ${q.durationMinutes} мин · ${q.passThreshold}% босго · хязгааргүй`
        : `${q.durationMinutes} мин · ${q.passThreshold}% босго · ${q.maxAttempts} оролдлого`;
}

function renderAttemptsCell(q: QuizListItem) {
  if (q.mode === "live") {
    return (
      <span className="flex items-center gap-1 text-xs text-foreground font-medium">
        <Users className="h-3 w-3 text-muted-foreground" />
        {q.liveParticipantCount} оролцогч
      </span>
    );
  }
  return (
    <div className="flex flex-col items-end gap-0.5 md:items-center">
      <span className="flex items-center gap-1 text-xs text-foreground font-medium">
        <Users className="h-3 w-3 text-muted-foreground" />
        {q.participantCount} ажилтан
      </span>
      <span className="text-xs text-muted-foreground">{q.attemptCount} оролдлого</span>
    </div>
  );
}

interface Props {
  quizzes: QuizListItem[];
}

export function QuizManageClient({ quizzes }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmPublish, setConfirmPublish] = useState<string | null>(null);
  const [confirmClose, setConfirmClose]     = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete]   = useState<string | null>(null);

  function refresh() { router.refresh(); }

  function handlePublish(id: string) {
    start(async () => {
      const res = await publishQuiz(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Тест нийтлэгдлээ.");
      setConfirmPublish(null);
      refresh();
    });
  }

  function handleClose(id: string) {
    start(async () => {
      const res = await closeQuiz(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Тест хаагдлаа.");
      setConfirmClose(null);
      refresh();
    });
  }

  function handleDelete(id: string) {
    start(async () => {
      const res = await deleteQuizDraft(id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Ноорог устгагдлаа.");
      setConfirmDelete(null);
      refresh();
    });
  }

  function renderActions(q: QuizListItem) {
    return (
      <>
        <button
          onClick={() => router.push(`/quiz/manage/${q.id}`)}
          title="Дэлгэрэнгүй"
          className="rounded p-1.5 text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
        >
          <Eye className="h-3.5 w-3.5" />
        </button>
        {q.status === "draft" && (
          <>
            <button
              onClick={() => setConfirmPublish(q.id)}
              disabled={isPending}
              title="Нийтлэх"
              className="rounded p-1.5 text-muted-foreground hover:text-green-600 hover:bg-muted transition-colors disabled:opacity-50"
            >
              <Globe className="h-3.5 w-3.5" />
            </button>
            <button
              onClick={() => setConfirmDelete(q.id)}
              disabled={isPending}
              title="Устгах"
              className="rounded p-1.5 text-muted-foreground hover:text-destructive hover:bg-muted transition-colors disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        {q.status === "published" && q.mode === "live" && !q.activeSessionId && (
          <button
            onClick={() => router.push(`/quiz/manage/live/new?quizId=${q.id}`)}
            title="Уралдаан үүсгэх"
            className="rounded p-1.5 text-muted-foreground hover:text-violet-600 hover:bg-muted transition-colors"
          >
            <Zap className="h-3.5 w-3.5" />
          </button>
        )}
        {q.status === "published" && q.mode === "live" && q.activeSessionId && (
          <button
            onClick={() => router.push(`/quiz/live/${q.activeSessionId}`)}
            title="Уралдаан харах"
            className="rounded p-1.5 text-muted-foreground hover:text-green-600 hover:bg-muted transition-colors"
          >
            <Radio className="h-3.5 w-3.5" />
          </button>
        )}
        {q.status === "published" && (
          <button
            onClick={() => setConfirmClose(q.id)}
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

  if (quizzes.length === 0) {
    return (
      <EmptyState
        title="Тест байхгүй байна"
        description="Шинэ тест үүсгэж эхэлнэ үү."
      />
    );
  }

  return (
    <>
      {/* Mobile: карт хэлбэр (<md) */}
      <div className="flex flex-col gap-3 md:hidden">
        {quizzes.map((q) => (
          <div
            key={q.id}
            className="rounded-xl border border-border bg-card p-4"
            style={{ boxShadow: "var(--shadow-sm)" }}
          >
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              {renderModeBadges(q)}
            </div>
            <button
              onClick={() => router.push(`/quiz/manage/${q.id}`)}
              className="block text-left font-semibold text-foreground line-clamp-2 leading-snug"
            >
              {q.title}
            </button>
            <p className="text-xs text-muted-foreground mt-0.5">{quizMetaText(q)}</p>
            <div className="mt-3 border-t border-border pt-1">
              <DataCardField label="Хүрээ">
                {QUIZ_AUDIENCE_LABELS[q.audienceType as QuizAudienceType]}
              </DataCardField>
              <DataCardField label="Хугацаа">
                {q.mode === "live" || q.mode === "practice" || q.mode === "compliance"
                  ? "—"
                  : `${formatDate(q.availableFrom)} – ${formatDate(q.availableTo)}`}
              </DataCardField>
              <DataCardField label="Оролдлого">{renderAttemptsCell(q)}</DataCardField>
              <DataCardField label="Төлөв"><StatusCell q={q} /></DataCardField>
            </div>
            <div className="mt-2 flex flex-wrap justify-end gap-1 border-t border-border pt-2">
              {renderActions(q)}
            </div>
          </div>
        ))}
      </div>

      {/* Table (md-с дээш) */}
      <div className="hidden md:block rounded-xl border border-border bg-card overflow-hidden shadow-sm">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/30">
              <th className="px-4 py-3 text-left text-xs font-semibold text-muted-foreground">Тест</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground hidden md:table-cell">Хүрээ</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground hidden lg:table-cell">Хугацаа</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Оролдлого</th>
              <th className="px-4 py-3 text-center text-xs font-semibold text-muted-foreground">Төлөв</th>
              <th className="px-4 py-3 text-right text-xs font-semibold text-muted-foreground">Үйлдэл</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {quizzes.map((q) => (
              <tr key={q.id} className="hover:bg-muted/20 transition-colors">
                <td className="px-4 py-3 max-w-xs">
                  <div className="flex items-center gap-1.5 mb-0.5">
                    {renderModeBadges(q)}
                  </div>
                  <p className="font-medium text-foreground line-clamp-2 leading-snug">{q.title}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{quizMetaText(q)}</p>
                </td>
                <td className="px-4 py-3 text-center hidden md:table-cell">
                  <span className="text-xs text-muted-foreground">
                    {QUIZ_AUDIENCE_LABELS[q.audienceType as QuizAudienceType]}
                  </span>
                </td>
                <td className="px-4 py-3 text-center hidden lg:table-cell">
                  <span className="text-xs text-muted-foreground">
                    {q.mode === "live" || q.mode === "practice" || q.mode === "compliance"
                      ? "—"
                      : <>{formatDate(q.availableFrom)} –<br />{formatDate(q.availableTo)}</>}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex justify-center">{renderAttemptsCell(q)}</div>
                </td>
                <td className="px-4 py-3 text-center">
                  <StatusCell q={q} />
                </td>
                <td className="px-4 py-3">
                  <div className="flex items-center justify-end gap-1">
                    {renderActions(q)}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <ConfirmDialog
        open={!!confirmPublish}
        onOpenChange={(v) => !v && setConfirmPublish(null)}
        title="Тест нийтлэх үү?"
        description="Нийтэлсний дараа ажилтнууд тест өгч эхэлж болно. Нийтэлсний дараа найрлага өөрчлөх боломжгүй."
        confirmLabel="Нийтлэх"
        onConfirm={async () => { if (confirmPublish) await handlePublish(confirmPublish); }}
      />

      <ConfirmDialog
        open={!!confirmClose}
        onOpenChange={(v) => !v && setConfirmClose(null)}
        title="Тест хаах уу?"
        description="Хаасны дараа ажилтнууд дахин өгч чадахгүй болно. Аль хэдийн эхэлсэн оролдлого дуусгах боломжтой хэвээр байна."
        confirmLabel="Хаах"
        variant="destructive"
        onConfirm={async () => { if (confirmClose) await handleClose(confirmClose); }}
      />

      <ConfirmDialog
        open={!!confirmDelete}
        onOpenChange={(v) => !v && setConfirmDelete(null)}
        title="Ноорог устгах уу?"
        description="Энэ үйлдлийг буцаах боломжгүй. Зөвхөн ноорог төлөвтэй тестийг устгах боломжтой."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={async () => { if (confirmDelete) await handleDelete(confirmDelete); }}
      />
    </>
  );
}
