"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { GraduationCap, Infinity as InfinityIcon, PlayCircle, Hourglass, Trophy } from "lucide-react";
import { startPracticeAttempt } from "@/server/actions/quiz-practice";
import type { MyPracticeItem } from "@/server/actions/quiz-practice";

interface Props {
  quizzes: MyPracticeItem[];
}

export function PracticeCard({ quiz }: { quiz: MyPracticeItem }) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  function handleStart() {
    start(async () => {
      const res = await startPracticeAttempt(quiz.id);
      if (!res.ok) { toast.error(res.error); return; }
      router.push(`/quiz/practice/${quiz.id}/take?a=${res.data.attemptId}`);
    });
  }

  function handleResume() {
    router.push(`/quiz/practice/${quiz.id}/take?a=${quiz.inProgressAttemptId}`);
  }

  return (
    <div className="rounded-xl border border-border bg-card shadow-sm hover:shadow-md transition-shadow p-5 flex flex-col gap-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex-1 min-w-0">
          <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400 mb-1.5">
            <GraduationCap className="h-2.5 w-2.5" /> Дадлага
          </span>
          <h3 className="font-semibold text-foreground leading-snug line-clamp-2">{quiz.title}</h3>
          {quiz.description && (
            <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{quiz.description}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        <span className="flex items-center gap-1.5">
          <InfinityIcon className="h-3.5 w-3.5" /> Хязгааргүй оролдлого
        </span>
        {quiz.attemptCount > 0 && (
          <span className="flex items-center gap-1.5">
            <Trophy className="h-3.5 w-3.5" />
            {quiz.attemptCount} удаа · шилдэг {quiz.bestPercentage ?? 0}%
          </span>
        )}
      </div>

      <div className="flex gap-2 mt-auto">
        {quiz.inProgressAttemptId && (
          <button
            onClick={handleResume}
            className="inline-flex items-center gap-2 rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700 transition-colors"
          >
            <Hourglass className="h-4 w-4" /> Үргэлжлүүлэх
          </button>
        )}
        <button
          onClick={handleStart}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-medium text-white hover:bg-emerald-700 transition-colors disabled:opacity-50"
        >
          <PlayCircle className="h-4 w-4" />
          {isPending ? "Эхлүүлж байна..." : quiz.attemptCount > 0 ? "Дахин эхлэх" : "Эхлүүлэх"}
        </button>
      </div>
    </div>
  );
}

export function MyPracticeList({ quizzes }: Props) {
  if (quizzes.length === 0) return null;
  return (
    <section>
      <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-widest mb-3">
        Дадлагын тестүүд
      </h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {quizzes.map((q) => <PracticeCard key={q.id} quiz={q} />)}
      </div>
    </section>
  );
}
