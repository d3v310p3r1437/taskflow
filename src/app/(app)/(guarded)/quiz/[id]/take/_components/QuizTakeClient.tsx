"use client";

import { useState, useEffect, useCallback, useTransition, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Clock, ChevronLeft, ChevronRight, CheckCircle2, AlertCircle } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { submitAnswer, submitAttempt } from "@/server/actions/quiz-take";
import type { AttemptQuestion } from "@/server/actions/quiz-take";

interface Props {
  attemptId:       string;
  quizId:          string;
  quizTitle:       string;
  startedAt:       string;   // ISO string
  durationMinutes: number;
  questions:       AttemptQuestion[];
}

function pad(n: number) { return String(n).padStart(2, "0"); }

function formatCountdown(ms: number): string {
  if (ms <= 0) return "00:00";
  const totalSec = Math.floor(ms / 1000);
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${pad(m)}:${pad(s)}`;
}

export function QuizTakeClient({
  attemptId, quizId, quizTitle, startedAt, durationMinutes, questions,
}: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  // Timer state
  const expiresAt = useRef(
    new Date(startedAt).getTime() + durationMinutes * 60 * 1000,
  );
  const [remaining, setRemaining] = useState(() => expiresAt.current - Date.now());
  const [expired, setExpired] = useState(remaining <= 0);
  const autoSubmitted = useRef(false);

  // Answer state: map from attemptQuestionId → answerId
  const [selected, setSelected] = useState<Record<string, string | null>>(() => {
    const init: Record<string, string | null> = {};
    for (const q of questions) init[q.attemptQuestionId] = q.selectedAnswerId;
    return init;
  });

  // Current question index
  const [current, setCurrent] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Auto-submit when timer hits 0
  const doAutoSubmit = useCallback(async () => {
    if (autoSubmitted.current) return;
    autoSubmitted.current = true;
    toast.info("Хугацаа дууслаа. Тест автоматаар илгээгдэж байна...");
    // QUIZ-001: алдаа (сүлжээ г.м.) гарсан ч overlay-д гацахгүй — үр дүнгийн хуудас руу шилжинэ.
    try { await submitAttempt(attemptId); } catch { /* result page shows the state */ }
    router.push(`/quiz/attempts/${attemptId}`);
  }, [attemptId, router]);

  useEffect(() => {
    // QUIZ-001: хугацаа нь аль хэдийн дууссан оролдлогыг (мэдэгдэл/refresh-ээр ирсэн)
    // mount дээр шууд илгээнэ — interval хэзээ ч эхлэхгүй тул өмнө нь overlay-д гацдаг байсан.
    if (expired) { void doAutoSubmit(); return; }
    const tick = setInterval(() => {
      const rem = expiresAt.current - Date.now();
      setRemaining(rem);
      if (rem <= 0) {
        clearInterval(tick);
        setExpired(true);
        void doAutoSubmit();
      }
    }, 500);
    return () => clearInterval(tick);
  }, [expired, doAutoSubmit]);

  async function handleAnswerSelect(q: AttemptQuestion, answerId: string) {
    if (expired) return;
    const prev = selected[q.attemptQuestionId];
    if (prev === answerId) return; // no change

    setSelected((s) => ({ ...s, [q.attemptQuestionId]: answerId }));

    // Fire-and-forget — optimistic UI
    start(async () => {
      const res = await submitAnswer(attemptId, q.attemptQuestionId, answerId);
      if (!res.ok) {
        if (res.error.includes("хугацаа")) {
          setExpired(true);
          void doAutoSubmit();
        } else {
          toast.error(res.error);
          // Revert
          setSelected((s) => ({ ...s, [q.attemptQuestionId]: prev ?? null }));
        }
      }
    });
  }

  function handleSubmitConfirm() {
    setConfirmOpen(false);
    start(async () => {
      const res = await submitAttempt(attemptId);
      if (res.ok) {
        router.push(`/quiz/attempts/${attemptId}`);
      } else {
        toast.error(res.error);
      }
    });
  }

  const q = questions[current];
  const answeredCount = Object.values(selected).filter(Boolean).length;
  const totalCount = questions.length;
  const unansweredCount = totalCount - answeredCount;

  const timerWarning = remaining > 0 && remaining < 5 * 60 * 1000; // < 5 min
  const timerCritical = remaining > 0 && remaining < 60 * 1000;      // < 1 min

  return (
    <div className="min-h-screen flex flex-col bg-background">
      {/* Header: title + timer */}
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="mx-auto max-w-3xl flex items-center justify-between px-4 py-3">
          <div className="flex-1 min-w-0 pr-4">
            <p className="text-xs text-muted-foreground">Тест өгч байна</p>
            <h1 className="text-sm font-semibold text-foreground truncate">{quizTitle}</h1>
          </div>

          <div className={`flex items-center gap-1.5 rounded-lg px-3 py-1.5 font-mono text-sm font-semibold tabular-nums ${
            timerCritical
              ? "bg-danger-subtle text-danger-emphasis"
              : timerWarning
                ? "bg-warning-subtle text-warning-emphasis"
                : "bg-muted text-foreground"
          }`}>
            <Clock className="h-3.5 w-3.5 shrink-0" />
            {expired ? "00:00" : formatCountdown(remaining)}
          </div>
        </div>

        {/* Progress bar */}
        <div className="h-1 bg-muted">
          <div
            className="h-full bg-primary transition-all duration-300"
            style={{ width: `${Math.max(0, (remaining / (durationMinutes * 60 * 1000)) * 100)}%` }}
          />
        </div>
      </header>

      {/* Question navigation dots */}
      <div className="border-b border-border bg-card/50 px-4 py-2">
        <div className="mx-auto max-w-3xl flex items-center gap-1.5 flex-wrap">
          <span className="text-xs text-muted-foreground mr-1">Асуулт:</span>
          {questions.map((_, i) => {
            const qId = questions[i].attemptQuestionId;
            const answered = !!selected[qId];
            return (
              <button
                key={i}
                type="button"
                onClick={() => setCurrent(i)}
                className={`h-7 w-7 rounded text-xs font-medium transition-colors ${
                  i === current
                    ? "bg-primary text-primary-foreground"
                    : answered
                      ? "bg-primary/15 text-primary border border-primary/30"
                      : "bg-muted text-muted-foreground hover:bg-muted/80"
                }`}
              >
                {i + 1}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main content */}
      <main className="flex-1 mx-auto w-full max-w-3xl px-4 py-8">
        {/* Question */}
        <div className="mb-6">
          <div className="flex items-center gap-2 mb-3">
            <span className="inline-flex h-7 w-7 items-center justify-center rounded-full bg-primary/10 text-xs font-semibold text-primary">
              {current + 1}
            </span>
            <span className="text-xs text-muted-foreground">{totalCount}-аас {current + 1}</span>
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
            const isSelected = selected[q.attemptQuestionId] === answer.id;
            return (
              <button
                key={answer.id}
                type="button"
                disabled={expired || isPending}
                onClick={() => handleAnswerSelect(q, answer.id)}
                className={`w-full text-left rounded-xl border p-4 transition-all ${
                  isSelected
                    ? "border-primary bg-primary/8 ring-1 ring-primary/30"
                    : "border-border bg-card hover:border-primary/40 hover:bg-muted/40"
                } disabled:opacity-60 disabled:cursor-not-allowed`}
              >
                <div className="flex items-start gap-3">
                  <span className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                    isSelected
                      ? "border-primary bg-primary"
                      : "border-muted-foreground"
                  }`}>
                    {isSelected && <span className="h-1.5 w-1.5 rounded-full bg-white" />}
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
      </main>

      {/* Footer: navigation + submit */}
      <footer className="sticky bottom-0 border-t border-border bg-card/95 backdrop-blur-sm px-4 py-3">
        <div className="mx-auto max-w-3xl flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setCurrent((c) => Math.max(0, c - 1))}
            disabled={current === 0}
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-40 transition-colors"
          >
            <ChevronLeft className="h-4 w-4" />
            Өмнөх
          </button>

          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            {unansweredCount === 0
              ? <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" /> Бүгд хариуллаа</span>
              : <span className="flex items-center gap-1"><AlertCircle className="h-3.5 w-3.5 text-warning" />{unansweredCount} хариулаагүй</span>
            }
          </div>

          {current < totalCount - 1 ? (
            <button
              type="button"
              onClick={() => setCurrent((c) => Math.min(totalCount - 1, c + 1))}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted transition-colors"
            >
              Дараах
              <ChevronRight className="h-4 w-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={expired || isPending}
              onClick={() => setConfirmOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-5 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50 transition-colors"
            >
              {isPending ? "Илгээж байна..." : "Тест дуусгах"}
            </button>
          )}
        </div>
      </footer>

      {/* Expired overlay */}
      {expired && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="quiz-expired-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 backdrop-blur-sm"
        >
          <div className="rounded-2xl border border-border bg-card p-8 text-center shadow-xl max-w-sm mx-4">
            <Clock className="h-10 w-10 text-warning mx-auto mb-4" />
            <h2 id="quiz-expired-title" className="text-lg font-semibold text-foreground mb-2">Хугацаа дуусаа</h2>
            <p className="text-sm text-muted-foreground">
              Тест автоматаар илгээгдэж байна...
            </p>
          </div>
        </div>
      )}

      {/* Submit confirm */}
      <ConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Тест дуусгах уу?"
        description={
          unansweredCount > 0
            ? `${unansweredCount} асуултад хариулаагүй байна. Хариулаагүй асуулт 0 оноо авна. Тест илгээхүү?`
            : "Тест дуусгаж илгээх гэж байна. Дуусгасны дараа буцаж засах боломжгүй."
        }
        confirmLabel="Илгээх"
        variant="default"
        onConfirm={handleSubmitConfirm}
      />
    </div>
  );
}
