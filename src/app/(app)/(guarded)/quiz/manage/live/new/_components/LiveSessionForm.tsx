"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, Plus, X, ChevronUp, ChevronDown, Zap } from "lucide-react";
import { createLiveSession } from "@/server/actions/quiz-live";
import type { LivePickerQuestion } from "@/server/actions/quiz";
import { QUIZ_DIFFICULTY_LABELS, type QuizDifficulty } from "@/db/schema/quiz";

interface SelectedQuestion {
  questionId:      string;
  text:            string;
  categoryName:    string;
  difficulty:      string;
  durationSeconds: number;
}

interface Props {
  quizId:    string;
  quizTitle: string;
  questions: LivePickerQuestion[];
}

const DIFF_COLORS: Record<string, string> = {
  easy:   "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400",
  medium: "bg-yellow-100 text-yellow-800 dark:bg-yellow-900/30 dark:text-yellow-400",
  hard:   "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400",
};

export function LiveSessionForm({ quizId, quizTitle, questions }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  const [search, setSearch]         = useState("");
  const [selected, setSelected]     = useState<SelectedQuestion[]>([]);
  const [serverError, setServerError] = useState("");

  const selectedIds = new Set(selected.map((s) => s.questionId));

  const filtered = questions.filter((q) =>
    !selectedIds.has(q.id) &&
    (q.text.toLowerCase().includes(search.toLowerCase()) ||
     q.categoryName.toLowerCase().includes(search.toLowerCase())),
  );

  function addQuestion(q: LivePickerQuestion) {
    setSelected((prev) => [
      ...prev,
      { questionId: q.id, text: q.text, categoryName: q.categoryName, difficulty: q.difficulty, durationSeconds: 30 },
    ]);
  }

  function removeQuestion(id: string) {
    setSelected((prev) => prev.filter((s) => s.questionId !== id));
  }

  function moveUp(idx: number) {
    if (idx === 0) return;
    setSelected((prev) => {
      const next = [...prev];
      [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
      return next;
    });
  }

  function moveDown(idx: number) {
    setSelected((prev) => {
      if (idx >= prev.length - 1) return prev;
      const next = [...prev];
      [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]];
      return next;
    });
  }

  function setDuration(idx: number, val: number) {
    setSelected((prev) => prev.map((s, i) => i === idx ? { ...s, durationSeconds: val } : s));
  }

  function handleSubmit() {
    if (selected.length === 0) { toast.error("Хамгийн багадаа 1 асуулт сонгоно уу."); return; }
    setServerError("");
    start(async () => {
      const res = await createLiveSession({
        quizId,
        questions: selected.map((s, i) => ({
          questionId:      s.questionId,
          sortOrder:       i,
          durationSeconds: s.durationSeconds,
        })),
      });
      if (!res.ok) { setServerError(res.error); toast.error(res.error); return; }
      toast.success("Уралдааны сесс үүслээ. Оролцогчид нэгдэж байна...");
      router.push(`/quiz/live/${res.data.sessionId}`);
    });
  }

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      {/* Left: question picker */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Асуултын сан ({questions.length} асуулт)
        </h2>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Асуулт хайх..."
            className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
          />
        </div>

        <div className="rounded-xl border border-border bg-card overflow-hidden">
          <div className="divide-y divide-border max-h-[480px] overflow-y-auto">
            {filtered.length === 0 && (
              <p className="text-sm text-muted-foreground text-center py-8">
                {search ? "Хайлтад тохирсон асуулт олдсонгүй." : "Бүх асуулт сонгогдсон байна."}
              </p>
            )}
            {filtered.map((q) => (
              <div key={q.id} className="flex items-start gap-3 p-3 hover:bg-muted/30 transition-colors">
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-foreground line-clamp-2">{q.text}</p>
                  <div className="flex items-center gap-2 mt-1">
                    <span className="text-xs text-muted-foreground">{q.categoryName}</span>
                    <span className={`text-xs rounded px-1.5 py-0.5 font-medium ${DIFF_COLORS[q.difficulty] ?? ""}`}>
                      {QUIZ_DIFFICULTY_LABELS[q.difficulty as QuizDifficulty] ?? q.difficulty}
                    </span>
                  </div>
                </div>
                <button
                  onClick={() => addQuestion(q)}
                  className="shrink-0 rounded-lg bg-primary/10 hover:bg-primary/20 p-1.5 text-primary transition-colors"
                  title="Нэмэх"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right: selected questions */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
          Сонгосон асуулт ({selected.length})
        </h2>

        {serverError && (
          <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
            {serverError}
          </div>
        )}

        {selected.length === 0 ? (
          <div className="rounded-xl border-2 border-dashed border-border p-8 text-center">
            <p className="text-sm text-muted-foreground">Зүүн талаас асуулт нэмнэ үү.</p>
          </div>
        ) : (
          <div className="rounded-xl border border-border bg-card overflow-hidden">
            <div className="divide-y divide-border max-h-[480px] overflow-y-auto">
              {selected.map((s, idx) => (
                <div key={s.questionId} className="flex items-start gap-2 p-3">
                  {/* Order controls */}
                  <div className="flex flex-col gap-0.5 shrink-0 mt-0.5">
                    <button onClick={() => moveUp(idx)} disabled={idx === 0} className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30">
                      <ChevronUp className="h-3.5 w-3.5" />
                    </button>
                    <span className="text-xs text-muted-foreground text-center w-5">{idx + 1}</span>
                    <button onClick={() => moveDown(idx)} disabled={idx === selected.length - 1} className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30">
                      <ChevronDown className="h-3.5 w-3.5" />
                    </button>
                  </div>

                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium text-foreground line-clamp-2">{s.text}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">{s.categoryName}</p>
                    {/* Duration */}
                    <div className="flex items-center gap-2 mt-2">
                      <label className="text-xs text-muted-foreground shrink-0">Хугацаа:</label>
                      <select
                        value={s.durationSeconds}
                        onChange={(e) => setDuration(idx, Number(e.target.value))}
                        className="text-xs rounded border border-input bg-background px-2 py-1 outline-none focus:ring-1 focus:ring-ring"
                      >
                        {[10, 15, 20, 30, 45, 60, 90, 120].map((sec) => (
                          <option key={sec} value={sec}>{sec} сек</option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <button onClick={() => removeQuestion(s.questionId)} className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:text-destructive hover:bg-muted transition-colors mt-0.5">
                    <X className="h-4 w-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        <button
          onClick={handleSubmit}
          disabled={isPending || selected.length === 0}
          className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
        >
          <Zap className="h-4 w-4" />
          {isPending ? "Үүсгэж байна..." : `Уралдаан эхлэх (${selected.length} асуулт)`}
        </button>
      </div>
    </div>
  );
}
