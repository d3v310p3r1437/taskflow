"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  Pencil, Globe, Lock, Trash2, Zap, Radio, Users, TrendingUp, CalendarDays, Clock,
  Trophy, Gauge, CheckCircle2, Layers, CalendarClock, GraduationCap, Infinity as InfinityIcon,
  ShieldCheck, ShieldAlert,
} from "lucide-react";
import { PageHeader } from "@/components/shared/PageHeader";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { publishQuiz, closeQuiz, deleteQuizDraft, type QuizDetail } from "@/server/actions/quiz";
import type { LiveQuizListItem } from "@/server/actions/quiz-live";
import {
  QUIZ_STATUS_LABELS, QUIZ_AUDIENCE_LABELS, QUIZ_RESULT_VISIBILITY_LABELS,
  QUIZ_DIFFICULTY_LABELS, LIVE_SESSION_STATUS_LABELS,
  type QuizStatus, type QuizAudienceType, type QuizResultVisibility,
  type QuizDifficulty, type LiveSessionStatus,
} from "@/db/schema/quiz";
import { formatDate, formatDateTime } from "@/lib/utils/format";

const STATUS_VARIANT: Record<QuizStatus, "neutral" | "success" | "info"> = {
  draft:     "neutral",
  published: "success",
  closed:    "info",
};

const SESSION_VARIANT: Record<LiveSessionStatus, "neutral" | "success" | "info" | "warning"> = {
  lobby:           "warning",
  active:          "success",
  question_result: "info",
  finished:        "neutral",
};

const DIFF_COLORS: Record<string, string> = {
  easy:   "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
  medium: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
  hard:   "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
};

interface Props {
  quiz:     QuizDetail;
  sessions: LiveQuizListItem[];
}

function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-sm font-medium text-foreground text-right">{value}</span>
    </div>
  );
}

function StatCard({ icon: Icon, label, value }: { icon: typeof Users; label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-muted/20 p-4">
      <div className="flex items-center gap-2 text-muted-foreground text-xs mb-1">
        <Icon className="h-3.5 w-3.5" /> {label}
      </div>
      <p className="text-2xl font-bold text-foreground">{value}</p>
    </div>
  );
}

export function QuizDetailClient({ quiz, sessions }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [confirmClose, setConfirmClose]     = useState(false);
  const [confirmDelete, setConfirmDelete]   = useState(false);

  const isLive       = quiz.mode === "live";
  const isPractice   = quiz.mode === "practice";
  const isStandard   = quiz.mode === "standard";
  const isCompliance = quiz.mode === "compliance";
  const practiceUnlimited = isPractice && new Date(quiz.availableTo).getFullYear() >= 2099;

  function handlePublish() {
    start(async () => {
      const res = await publishQuiz(quiz.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Тест нийтлэгдлээ.");
      setConfirmPublish(false);
      router.refresh();
    });
  }

  function handleClose() {
    start(async () => {
      const res = await closeQuiz(quiz.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Тест хаагдлаа.");
      setConfirmClose(false);
      router.refresh();
    });
  }

  function handleDelete() {
    start(async () => {
      const res = await deleteQuizDraft(quiz.id);
      if (!res.ok) { toast.error(res.error); return; }
      toast.success("Ноорог устгагдлаа.");
      router.push("/quiz/manage");
    });
  }

  const btnBase = "inline-flex items-center gap-1.5 rounded-lg px-3 py-2 text-sm font-medium transition-colors disabled:opacity-50";

  return (
    <div className="space-y-6">
      <PageHeader
        breadcrumbs={[
          { label: "Тест удирдах", href: "/quiz/manage" },
          { label: quiz.title },
        ]}
        title={quiz.title}
        description={quiz.description ?? undefined}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {quiz.status === "draft" && (
              <>
                <Link
                  href={`/quiz/manage/${quiz.id}/edit`}
                  className={`${btnBase} border border-border text-foreground hover:bg-muted`}
                >
                  <Pencil className="h-4 w-4" /> Засах
                </Link>
                <button
                  onClick={() => setConfirmPublish(true)}
                  disabled={isPending}
                  className={`${btnBase} bg-primary text-primary-foreground hover:bg-primary/90`}
                >
                  <Globe className="h-4 w-4" /> Нийтлэх
                </button>
                <button
                  onClick={() => setConfirmDelete(true)}
                  disabled={isPending}
                  className={`${btnBase} border border-border text-destructive hover:bg-destructive/10`}
                >
                  <Trash2 className="h-4 w-4" /> Устгах
                </button>
              </>
            )}
            {quiz.status === "published" && isLive && !quiz.activeSessionId && (
              <Link
                href={`/quiz/manage/live/new?quizId=${quiz.id}`}
                className={`${btnBase} bg-violet-600 text-white hover:bg-violet-700`}
              >
                <Zap className="h-4 w-4" /> Уралдаан үүсгэх
              </Link>
            )}
            {quiz.status === "published" && isLive && quiz.activeSessionId && (
              <Link
                href={`/quiz/live/${quiz.activeSessionId}`}
                className={`${btnBase} bg-green-600 text-white hover:bg-green-700`}
              >
                <Radio className="h-4 w-4" /> Уралдаан руу орох
              </Link>
            )}
            {quiz.status === "published" && (
              <button
                onClick={() => setConfirmClose(true)}
                disabled={isPending}
                className={`${btnBase} border border-border text-foreground hover:bg-muted`}
              >
                <Lock className="h-4 w-4" /> Хаах
              </button>
            )}
          </div>
        }
      />

      {/* Overview badges */}
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge
          variant={STATUS_VARIANT[quiz.status as QuizStatus]}
          label={QUIZ_STATUS_LABELS[quiz.status as QuizStatus]}
          dot
        />
        {isLive && (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400">
            <Zap className="h-3 w-3" /> Уралдааны горим
          </span>
        )}
        {isPractice && (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400">
            <GraduationCap className="h-3 w-3" /> Дадлагын горим
          </span>
        )}
        {isStandard && (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-muted text-muted-foreground">
            Энгийн тест
          </span>
        )}
        {isCompliance && (
          <span className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium bg-red-100 text-red-700 dark:bg-red-900/30 dark:text-red-400">
            <ShieldCheck className="h-3 w-3" /> Заавал (compliance)
          </span>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Settings */}
        <section className="rounded-xl border border-border bg-card p-6 space-y-1">
          <h2 className="text-sm font-semibold text-foreground mb-3">Тохиргоо</h2>
          <InfoRow label="Хамрагдах хүрээ" value={QUIZ_AUDIENCE_LABELS[quiz.audienceType as QuizAudienceType]} />
          <InfoRow label="Хамрагдах ажилтан" value={`${quiz.targetCount} ажилтан`} />
          {isStandard && (
            <>
              <InfoRow
                label="Хугацаа"
                value={<span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />{formatDate(quiz.availableFrom)} – {formatDate(quiz.availableTo)}</span>}
              />
              <InfoRow
                label="Үргэлжлэх хугацаа"
                value={<span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-muted-foreground" />{quiz.durationMinutes} мин</span>}
              />
              <InfoRow label="Тэнцэх босго" value={`${quiz.passThreshold}%`} />
              <InfoRow label="Оролдлогын тоо" value={quiz.maxAttempts} />
              <InfoRow label="Үр дүн" value={QUIZ_RESULT_VISIBILITY_LABELS[quiz.resultVisibility as QuizResultVisibility]} />
              <InfoRow label="Гэрчилгээ" value={quiz.certificateEnabled ? "Олгоно" : "Олгохгүй"} />
            </>
          )}
          {isPractice && (
            <>
              <InfoRow
                label="Хугацаа"
                value={practiceUnlimited
                  ? <span className="inline-flex items-center gap-1"><InfinityIcon className="h-3.5 w-3.5 text-muted-foreground" />Хязгааргүй</span>
                  : <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5 text-muted-foreground" />{formatDate(quiz.availableFrom)} – {formatDate(quiz.availableTo)}</span>}
              />
              <InfoRow label="Оролдлого" value="Хязгааргүй" />
              <InfoRow label="Дүн үнэлгээнд" value="Орохгүй (зөвхөн сурах)" />
            </>
          )}
          {isCompliance && (
            <>
              <InfoRow
                label="Тэнцэх эцсийн хугацаа"
                value={quiz.complianceDueAt
                  ? <span className="inline-flex items-center gap-1"><ShieldAlert className="h-3.5 w-3.5 text-muted-foreground" />{formatDateTime(quiz.complianceDueAt)}</span>
                  : "—"}
              />
              <InfoRow
                label="Үргэлжлэх хугацаа"
                value={<span className="inline-flex items-center gap-1"><Clock className="h-3.5 w-3.5 text-muted-foreground" />{quiz.durationMinutes} мин</span>}
              />
              <InfoRow label="Тэнцэх босго" value={`${quiz.passThreshold}%`} />
              <InfoRow label="Оролдлого" value="Хязгааргүй (тэнцтэл)" />
              <InfoRow label="Гэрчилгээ" value={quiz.certificateEnabled ? "Олгоно" : "Олгохгүй"} />
            </>
          )}
          {isLive && (
            <>
              <InfoRow
                label="Эхлэх төрөл"
                value={quiz.liveStartType === "scheduled" ? "Товлосон цагт" : "Гараар"}
              />
              {quiz.liveStartType === "scheduled" && quiz.liveScheduledAt && (
                <InfoRow
                  label="Товлосон цаг"
                  value={<span className="inline-flex items-center gap-1"><CalendarClock className="h-3.5 w-3.5 text-muted-foreground" />{formatDateTime(quiz.liveScheduledAt)}</span>}
                />
              )}
            </>
          )}
          <InfoRow label="Үүсгэсэн" value={formatDateTime(quiz.createdAt)} />
        </section>

        {/* Stats — mode-specific */}
        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-sm font-semibold text-foreground mb-3">Статистик</h2>
          {isLive && (
            <div className="grid grid-cols-2 gap-4">
              <StatCard icon={Layers} label="Сесс" value={quiz.liveStats?.sessionCount ?? 0} />
              <StatCard icon={Users} label="Оролцсон" value={quiz.liveStats?.participantCount ?? 0} />
              <StatCard icon={Gauge} label="Дундаж оноо" value={quiz.liveStats?.avgScore ?? 0} />
              <StatCard icon={Trophy} label="Дээд оноо" value={quiz.liveStats?.maxScore ?? 0} />
            </div>
          )}
          {isPractice && (
            <div className="grid grid-cols-2 gap-4">
              <StatCard icon={TrendingUp} label="Дадлага өгсөн" value={quiz.standardStats?.completedCount ?? 0} />
              <StatCard icon={Users} label="Оролцсон ажилтан" value={quiz.participantCount} />
              <StatCard icon={Gauge} label="Дундаж оноо" value={`${quiz.standardStats?.avgPercentage ?? 0}%`} />
            </div>
          )}
          {(isStandard || isCompliance) && (
            <div className="grid grid-cols-2 gap-4">
              <StatCard icon={TrendingUp} label="Оролдлого" value={quiz.standardStats?.completedCount ?? 0} />
              <StatCard icon={Users} label="Өгсөн ажилтан" value={quiz.participantCount} />
              <StatCard icon={Gauge} label="Дундаж оноо" value={`${quiz.standardStats?.avgPercentage ?? 0}%`} />
              <StatCard icon={CheckCircle2} label="Тэнцсэн хувь" value={`${quiz.standardStats?.passRate ?? 0}%`} />
            </div>
          )}
        </section>
      </div>

      {/* Composition (standard) */}
      {!isLive && (
        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-sm font-semibold text-foreground mb-3">Асуултын найрлага</h2>
          {quiz.compositions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Найрлага тодорхойлоогүй байна.</p>
          ) : (
            <div className="divide-y divide-border">
              {quiz.compositions.map((c) => (
                <div key={c.id} className="flex items-center justify-between py-2.5">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-foreground">{c.categoryName}</span>
                    <span className={`text-xs rounded px-1.5 py-0.5 font-medium ${DIFF_COLORS[c.difficulty] ?? ""}`}>
                      {QUIZ_DIFFICULTY_LABELS[c.difficulty as QuizDifficulty] ?? c.difficulty}
                    </span>
                  </div>
                  <span className="text-sm text-muted-foreground">{c.questionCount} асуулт</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Sessions (live) */}
      {isLive && (
        <section className="rounded-xl border border-border bg-card p-6">
          <h2 className="text-sm font-semibold text-foreground mb-3">Уралдааны сессүүд</h2>
          {quiz.status === "draft" ? (
            <p className="text-sm text-muted-foreground">
              Тестийг нийтэлсний дараа уралдааны сесс үүсгэх боломжтой.
            </p>
          ) : sessions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Одоогоор сесс үүсээгүй байна.</p>
          ) : (
            <div className="divide-y divide-border">
              {sessions.map((s) => {
                const active = s.status !== "finished";
                return (
                  <div key={s.sessionId} className="flex items-center justify-between gap-4 py-3">
                    <div className="flex items-center gap-3">
                      <StatusBadge
                        variant={SESSION_VARIANT[s.status as LiveSessionStatus]}
                        label={LIVE_SESSION_STATUS_LABELS[s.status as LiveSessionStatus]}
                        dot
                      />
                      <span className="text-xs text-muted-foreground">
                        {s.participantCount} оролцогч · {s.totalQuestions} асуулт · {formatDateTime(s.createdAt)}
                      </span>
                    </div>
                    <Link
                      href={`/quiz/live/${s.sessionId}`}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted transition-colors"
                    >
                      <Radio className="h-3.5 w-3.5" />
                      {active ? "Удирдах" : "Дүн харах"}
                    </Link>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      )}

      <ConfirmDialog
        open={confirmPublish}
        onOpenChange={setConfirmPublish}
        title="Тест нийтлэх үү?"
        description="Нийтэлсний дараа ажилтнууд тест өгч эхэлж болно. Нийтэлсний дараа найрлага өөрчлөх боломжгүй."
        confirmLabel="Нийтлэх"
        onConfirm={handlePublish}
      />

      <ConfirmDialog
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Тест хаах уу?"
        description="Хаасны дараа ажилтнууд дахин өгч чадахгүй болно."
        confirmLabel="Хаах"
        variant="destructive"
        onConfirm={handleClose}
      />

      <ConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title="Ноорог устгах уу?"
        description="Энэ үйлдлийг буцаах боломжгүй. Зөвхөн ноорог төлөвтэй тестийг устгах боломжтой."
        confirmLabel="Устгах"
        variant="destructive"
        onConfirm={handleDelete}
      />
    </div>
  );
}
