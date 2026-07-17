"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  GraduationCap, ChevronRight, CheckCircle2, XCircle, RotateCcw, Lightbulb, ListChecks,
} from "lucide-react";
import {
  submitPracticeAnswer, finishPracticeAttempt, startPracticeAttempt,
  type PracticeFinishResult,
} from "@/server/actions/quiz-practice";
import type { AttemptQuestion } from "@/server/actions/quiz-take";

interface Props {
  attemptId: string;
  quizId:    string;
  quizTitle: string;
  questions: AttemptQuestion[];
}

interface Feedback {
  selectedAnswerId: string;
  isCorrect:        boolean;
  correctAnswerId:  string | null;
  explanation:      string | null;
}

export function PracticeTakeClient({ attemptId, quizId, quizTitle, questions }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  const [current,  setCurrent]  = useState(0);
  const [feedback, setFeedback] = useState<Record<string, Feedback>>({});
  const [finished, setFinished] = useState<PracticeFinishResult | null>(null);

  const q         = questions[current];
  const fb         = q ? feedback[q.attemptQuestionId] : undefined;
  const answered   = !!fb;
  const isLast     = current === questions.length - 1;
  const answeredCount = Object.keys(feedback).length;

  function handleSelect(answerId: string) {
    if (answered || isPending) return;
    start(async () => {
      const res = await submitPracticeAnswer(attemptId, q.attemptQuestionId, answerId);
      if (!res.ok) { toast.error(res.error); return; }
      setFeedback((s) => ({
        ...s,
        [q.attemptQuestionId]: {
          selectedAnswerId: answerId,
          isCorrect:        res.data.isCorrect,
          correctAnswerId:  res.data.correctAnswerId,
          explanation:      res.data.explanation,
        },
      }));
    });
  }

  function handleNext() {
    if (!isLast) { setCurrent((c) => c + 1); return; }
    start(async () => {
      const res = await finishPracticeAttempt(attemptId);
      if (!res.ok) { toast.error(res.error); return; }
      setFinished(res.data);
    });
  }

  function handleRestart() {
    start(async () => {
      const res = await startPracticeAttempt(quizId);
      if (!res.ok) { toast.error(res.error); return; }
      router.push(`/quiz/practice/${quizId}/take?a=${res.data.attemptId}`);
      router.refresh();
    });
  }

  // ── Summary view ────────────────────────────────────────────
  if (finished) {
    const pct = finished.percentage;
    const good = pct >= 80;
    return (
      <div className="min-h-screen flex items-center justify-center bg-background px-4 py-10">
        <div className="w-full max-w-md rounded-2xl border border-border bg-card p-8 text-center shadow-sm">
          <div className={`mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full ${
            good ? "bg-emerald-100 dark:bg-emerald-950/40" : "bg-amber-100 dark:bg-amber-950/40"
          }`}>
            <GraduationCap className={`h-8 w-8 ${good ? "text-emerald-600" : "text-amber-600"}`} />
          </div>
          <h1 className="text-lg font-semibold text-foreground">Дадлага дууслаа</h1>
          <p className="text-xs text-muted-foreground mt-1">{quizTitle}</p>

          <div className="my-6">
            <p className={`text-4xl font-bold tabular-nums ${good ? "text-emerald-600" : "text-amber-600"}`}>{pct}%</p>
            <p className="text-sm text-muted-foreground mt-1">
              {finished.correctCount} / {finished.totalCount} зөв хариулт
            </p>
          </div>

          <p className="text-xs text-muted-foreground mb-6">
            Дадлагын дүн үнэлгээнд ороогүй — зөвхөн өөрийгөө сорих зорилготой.
          </p>

          <div className="flex flex-col gap-2">
            <button
              onClick={handleRestart}
              disabled={isPending}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-2.5 text-sm font-medium text-white hover:bg-emerald-700 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="h-4 w-4" />
              {isPending ? "Эхлүүлж байна..." : "Дахин эхлэх"}
            </button>
            <button
              onClick={() => router.push("/quiz")}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-border px-5 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              <ListChecks className="h-4 w-4" />
              Тест жагсаалт руу
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ── Question view ───────────────────────────────────────────
  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto max-w-3xl flex items-center justify-between px-4 py-3">
          <div className="flex-1 min-w-0 pr-4">
            <p className="text-xs text-emerald-600 dark:text-emerald-400 flex items-center gap-1.5">
              <GraduationCap className="h-3.5 w-3.5" /> Дадлага
            </p>
            <h1 className="text-sm font-semibold text-foreground truncate">{quizTitle}</h1>
          </div>
          <span className="text-xs text-muted-foreground tabular-nums">
            {answeredCount}/{questions.length} хариулсан
          </span>
        </div>
        <div className="h-1 bg-muted">
          <div
            className="h-full bg-emerald-500 transition-all duration-300"
            style={{ width: `${(answeredCount / questions.length) * 100}%` }}
          />
        </div>
      </header>

      {/* Main */}
      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-8">
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-emerald-100 text-xs font-semibold text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400">
              {current + 1}
            </span>
            <span className="text-xs text-muted-foreground">{questions.length}-аас {current + 1}</span>
          </div>
          <p className="text-base font-medium text-foreground leading-relaxed">{q.questionText}</p>
          {q.questionImageUrl && (
            <img
              src={q.questionImageUrl}
              alt="Асуулт зураг"
              className="mt-4 max-h-64 rounded-lg border border-border object-contain"
            />
          )}
        </div>

        {/* Answers */}
        <div className="space-y-3">
          {q.answers.map((answer) => {
            const isSelected = fb?.selectedAnswerId === answer.id;
            const isCorrect  = answered && fb?.correctAnswerId === answer.id;
            const isWrongPick = answered && isSelected && !fb?.isCorrect;

            let cls = "border-border bg-card hover:border-emerald-400 hover:bg-muted/40";
            if (answered) {
              if (isCorrect)        cls = "border-green-500 bg-green-50 dark:bg-green-950/30";
              else if (isWrongPick) cls = "border-red-500 bg-red-50 dark:bg-red-950/30";
              else                  cls = "border-border bg-card opacity-70";
            }

            return (
              <button
                key={answer.id}
                type="button"
                disabled={answered || isPending}
                onClick={() => handleSelect(answer.id)}
                className={`w-full text-left rounded-xl border p-4 transition-all ${cls} disabled:cursor-default`}
              >
                <div className="flex items-start gap-3">
                  <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center">
                    {answered && isCorrect && <CheckCircle2 className="h-5 w-5 text-green-600" />}
                    {answered && isWrongPick && <XCircle className="h-5 w-5 text-red-600" />}
                    {(!answered || (!isCorrect && !isWrongPick)) && (
                      <span className={`h-4 w-4 rounded-full border-2 ${isSelected ? "border-emerald-500" : "border-muted-foreground"}`} />
                    )}
                  </span>
                  <div className="flex-1 min-w-0">
                    <span className="text-sm text-foreground">{answer.text}</span>
                    {answer.imageUrl && (
                      <img
                        src={answer.imageUrl}
                        alt="Хариулт зураг"
                        className="mt-2 max-h-36 rounded border border-border object-contain"
                      />
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* Feedback + explanation */}
        {answered && (
          <div className="mt-5 space-y-3">
            <div className={`flex items-center gap-2 text-sm font-medium ${
              fb!.isCorrect ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
            }`}>
              {fb!.isCorrect
                ? <><CheckCircle2 className="h-4 w-4" /> Зөв хариулсан байна</>
                : <><XCircle className="h-4 w-4" /> Буруу — зөв хариултыг ногооноор тэмдэглэв</>}
            </div>
            {fb!.explanation && (
              <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50/60 dark:bg-emerald-950/20 p-4">
                <p className="flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400 mb-1">
                  <Lightbulb className="h-3.5 w-3.5" /> Тайлбар
                </p>
                <p className="text-sm text-foreground leading-relaxed">{fb!.explanation}</p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="sticky bottom-0 border-t border-border bg-card/95 backdrop-blur-sm px-4 py-3">
        <div className="mx-auto max-w-3xl flex items-center justify-end">
          <button
            type="button"
            disabled={!answered || isPending}
            onClick={handleNext}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-5 py-2 text-sm font-medium text-white hover:bg-emerald-700 disabled:opacity-40 transition-colors"
          >
            {isLast ? "Дүн харах" : "Дараагийн асуулт"}
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </footer>
    </div>
  );
}
