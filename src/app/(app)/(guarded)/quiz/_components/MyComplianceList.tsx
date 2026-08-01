"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Clock, CheckCircle2, XCircle, PlayCircle, Hourglass, ShieldAlert, ShieldCheck, Award } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { startAttempt } from "@/server/actions/quiz-take";
import type { MyComplianceItem } from "@/server/actions/quiz-take";
import { formatDateTime } from "@/lib/utils/format";

interface Props {
  quizzes: MyComplianceItem[];
}

function complianceBadge(q: MyComplianceItem) {
  if (q.passed) return <StatusBadge variant="success" label="Тэнцсэн" dot />;
  if (q.locked) return <StatusBadge variant="danger" label="Хугацаа хэтэрсэн" dot />;
  if (q.inProgressAttemptId) return <StatusBadge variant="info" label="Үргэлжилж байна" dot />;
  return <StatusBadge variant="warning" label="Тэнцээгүй" dot />;
}

export function ComplianceCard({ quiz }: { quiz: MyComplianceItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  function handleStart() {
    start(async () => {
      const res = await startAttempt(quiz.id);
      if (!res.ok) { toast.error(res.error); return; }
      router.push(`/quiz/${quiz.id}/take?a=${res.data.attemptId}`);
    });
  }

  function handleResume() {
    router.push(`/quiz/${quiz.id}/take?a=${quiz.inProgressAttemptId}`);
  }

  return (
    <div
      className={[
        "rounded-xl border bg-card shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-4",
        quiz.passed
          ? "border-border"
          : "border-red-300 dark:border-red-800",
      ].join(" ")}
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <StatusBadge variant="danger" label="Заавал" />
          </div>
          <h3 className="font-semibold text-foreground leading-snug line-clamp-2 mt-1.5">{quiz.title}</h3>
          {quiz.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{quiz.description}</p>
          )}
        </div>
        {complianceBadge(quiz)}
      </div>

      {/* Meta */}
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {quiz.durationMinutes} мин
        </span>
        {quiz.complianceDueAt && (
          <span className="flex items-center gap-1.5">
            <ShieldAlert className="h-3.5 w-3.5" />
            Эцсийн хугацаа: {formatDateTime(quiz.complianceDueAt)}
          </span>
        )}
        <span className="flex items-center gap-1.5">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {quiz.passThreshold}% тэнцэх босго
        </span>
      </div>

      {/* Best score */}
      {quiz.bestPercentage !== null && (
        <div className="flex items-center gap-2">
          {quiz.passed
            ? <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0" />
            : <XCircle className="h-4 w-4 text-red-500 shrink-0" />}
          <span className="text-sm font-medium text-foreground">
            Хамгийн өндөр оноо:{" "}
            <span className={quiz.passed ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}>
              {quiz.bestPercentage}%
            </span>
          </span>
        </div>
      )}

      {/* Actions */}
      <div className="flex flex-wrap gap-2 mt-auto">
        {!quiz.passed && quiz.inProgressAttemptId && (
          <button
            onClick={handleResume}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 transition-colors"
          >
            <Hourglass className="h-4 w-4" />
            Үргэлжлүүлэх
          </button>
        )}
        {!quiz.passed && !quiz.inProgressAttemptId && (
          <button
            onClick={handleStart}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors disabled:opacity-50"
          >
            <PlayCircle className="h-4 w-4" />
            {isPending ? "Эхлүүлж байна..." : quiz.attemptCount > 0 ? "Дахин өгөх" : "Тест өгөх"}
          </button>
        )}
        {quiz.passed && quiz.passedAttemptId && (
          <a
            href={`/quiz/attempts/${quiz.passedAttemptId}`}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            {quiz.certificateEnabled ? <Award className="h-4 w-4" /> : <ShieldCheck className="h-4 w-4" />}
            {quiz.certificateEnabled ? "Гэрчилгээ / Үр дүн" : "Үр дүн харах"}
          </a>
        )}
      </div>
    </div>
  );
}

export function MyComplianceList({ quizzes }: Props) {
  if (quizzes.length === 0) return null;

  const locked    = quizzes.filter((q) => q.locked);
  const pending   = quizzes.filter((q) => !q.locked && !q.passed);
  const completed = quizzes.filter((q) => q.passed);

  return (
    <div className="space-y-6">
      {/* Блоклогдсон — систем хаагдсан сэрэмжлүүлэг */}
      {locked.length > 0 && (
        <div className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-5">
          <div className="flex items-start gap-3">
            <ShieldAlert className="h-6 w-6 text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-red-800 dark:text-red-300">
                Заавал тестэд тэнцэх шаардлагатай
              </p>
              <p className="text-sm text-red-700 dark:text-red-400">
                Та дараах заавал тест(үүд)-д тэнцэх ёстой. Тэнцтэл системийн бусад хэсэгт хандах
                боломжгүй — зөвхөн энэ тестийг өгнө.
              </p>
              <ul className="text-sm text-red-700 dark:text-red-400 list-disc list-inside pt-1">
                {locked.map((q) => <li key={q.id}>{q.title}</li>)}
              </ul>
            </div>
          </div>
        </div>
      )}

      <section>
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3 flex items-center gap-2">
          <ShieldCheck className="h-4 w-4" />
          Заавал тестүүд
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {locked.map((q) => <ComplianceCard key={q.id} quiz={q} />)}
          {pending.map((q) => <ComplianceCard key={q.id} quiz={q} />)}
          {completed.map((q) => <ComplianceCard key={q.id} quiz={q} />)}
        </div>
      </section>
    </div>
  );
}
