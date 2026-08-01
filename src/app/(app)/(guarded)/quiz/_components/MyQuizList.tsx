"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Clock, CalendarDays, RotateCcw, CheckCircle2, XCircle, PlayCircle, Hourglass } from "lucide-react";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { EmptyState } from "@/components/shared/EmptyState";
import { startAttempt } from "@/server/actions/quiz-take";
import type { MyQuizItem } from "@/server/actions/quiz-take";
import { formatDate } from "@/lib/utils/format";

interface Props {
  quizzes: MyQuizItem[];
}

function quizStatusBadge(q: MyQuizItem) {
  if (q.passed) return <StatusBadge variant="success" label="Тэнцсэн" dot />;
  if (q.attemptCount > 0 && q.attemptCount >= q.maxAttempts) return <StatusBadge variant="danger" label="Оролдлого дууссан" dot />;
  if (q.inProgressAttemptId) return <StatusBadge variant="info" label="Үргэлжилж байна" dot />;
  if (q.attemptCount > 0) return <StatusBadge variant="warning" label={`${q.attemptCount}/${q.maxAttempts} оролдсон`} dot />;
  if (!q.windowOpen) {
    const now = new Date();
    if (now < q.availableFrom) return <StatusBadge variant="neutral" label="Эхлээгүй" />;
    return <StatusBadge variant="neutral" label="Дууссан" />;
  }
  return <StatusBadge variant="neutral" label="Өгөөгүй" />;
}

export function QuizCard({ quiz }: { quiz: MyQuizItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  const canStart = quiz.windowOpen &&
    !quiz.passed &&
    quiz.attemptCount < quiz.maxAttempts &&
    !quiz.inProgressAttemptId;

  const canResume = quiz.windowOpen && !!quiz.inProgressAttemptId;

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
    <div className="rounded-xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-4">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-foreground leading-snug line-clamp-2">{quiz.title}</h3>
          {quiz.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{quiz.description}</p>
          )}
        </div>
        {quizStatusBadge(quiz)}
      </div>

      {/* Meta */}
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <Clock className="h-3.5 w-3.5" />
          {quiz.durationMinutes} мин
        </span>
        <span className="flex items-center gap-1.5">
          <CalendarDays className="h-3.5 w-3.5" />
          {formatDate(quiz.availableFrom)} – {formatDate(quiz.availableTo)}
        </span>
        <span className="flex items-center gap-1.5">
          <RotateCcw className="h-3.5 w-3.5" />
          {quiz.attemptCount}/{quiz.maxAttempts} оролдлого
        </span>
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
            Хамгийн өндөр оноо: <span className={quiz.passed ? "text-green-700 dark:text-green-400" : "text-red-600 dark:text-red-400"}>{quiz.bestPercentage}%</span>
          </span>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-2 mt-auto">
        {canResume && (
          <button
            onClick={handleResume}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 transition-colors"
          >
            <Hourglass className="h-4 w-4" />
            Үргэлжлүүлэх
          </button>
        )}
        {canStart && (
          <button
            onClick={handleStart}
            disabled={isPending}
            className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
          >
            <PlayCircle className="h-4 w-4" />
            {isPending ? "Эхлүүлж байна..." : quiz.attemptCount > 0 ? "Дахин өгөх" : "Эхлүүлэх"}
          </button>
        )}
        {quiz.attemptCount > 0 && !quiz.inProgressAttemptId && (
          <a
            href={`/quiz/${quiz.id}/result`}
            className="inline-flex items-center gap-2 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
          >
            Үр дүн харах
          </a>
        )}
      </div>
    </div>
  );
}

export function MyQuizList({ quizzes }: Props) {
  if (quizzes.length === 0) {
    return (
      <EmptyState
        title="Тест байхгүй байна"
        description="Танд одоогоор тест оногдоогүй байна."
      />
    );
  }

  const active    = quizzes.filter((q) => q.windowOpen && !q.passed && q.attemptCount < q.maxAttempts);
  const completed = quizzes.filter((q) => q.passed || q.attemptCount >= q.maxAttempts);
  const upcoming  = quizzes.filter((q) => !q.windowOpen && new Date() < q.availableFrom);
  const closed    = quizzes.filter((q) => !q.windowOpen && new Date() > q.availableTo && !q.passed);

  return (
    <div className="space-y-8">
      {active.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3">Идэвхтэй тестүүд</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {active.map((q) => <QuizCard key={q.id} quiz={q} />)}
          </div>
        </section>
      )}
      {upcoming.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3">Эхлэх тестүүд</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {upcoming.map((q) => <QuizCard key={q.id} quiz={q} />)}
          </div>
        </section>
      )}
      {completed.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3">Дууссан тестүүд</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {completed.map((q) => <QuizCard key={q.id} quiz={q} />)}
          </div>
        </section>
      )}
      {closed.length > 0 && (
        <section>
          <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3">Хугацаа дууссан</h2>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {closed.map((q) => <QuizCard key={q.id} quiz={q} />)}
          </div>
        </section>
      )}
    </div>
  );
}
