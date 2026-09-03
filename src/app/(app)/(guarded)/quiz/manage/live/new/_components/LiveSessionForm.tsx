"use client";

import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, Plus, X, ChevronUp, ChevronDown, Zap, Shuffle, Users, UserCheck, CalendarClock } from "lucide-react";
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

const DURATION_OPTIONS = [10, 15, 20, 30, 45, 60, 90, 120];

export function LiveSessionForm({ quizId, quizTitle, questions }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [serverError, setServerError] = useState("");

  // Selection mode
  const [selectionMode, setSelectionMode] = useState<"manual" | "random">("manual");

  // Manual mode state
  const [search, setSearch]     = useState("");
  const [selected, setSelected] = useState<SelectedQuestion[]>([]);

  // Random mode state
  const allCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const q of questions) map.set(q.categoryId, q.categoryName);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [questions]);

  const [randomCats,     setRandomCats]     = useState<string[]>([]);
  const [randomDiffs,    setRandomDiffs]    = useState<string[]>(["easy", "medium", "hard"]);
  const [randomCount,    setRandomCount]    = useState(30);
  const [randomDuration, setRandomDuration] = useState(10);

  // Оролцогчийн лимит (soft cap) — хоосон бол хязгааргүй
  const [participantLimit, setParticipantLimit] = useState("");
  const limitValue = participantLimit.trim() === "" ? null : Math.min(500, Math.max(1, parseInt(participantLimit) || 1));

  // Зохион байгуулагч өөрөө оролцох эсэх — анхны утга ТИЙМ
  const [hostPlays, setHostPlays] = useState(true);

  // Тогтоосон цагт автоматаар эхлэх (сервер талаас) — эхлэлт зөвхөн серверийн цагаар
  const [autoStart,        setAutoStart]        = useState(false);
  const [scheduledStartAt, setScheduledStartAt] = useState("");

  const randomPool = useMemo(() =>
    questions.filter(
      (q) =>
        (randomCats.length === 0 || randomCats.includes(q.categoryId)) &&
        randomDiffs.includes(q.difficulty),
    ),
    [questions, randomCats, randomDiffs],
  );

  // ── Manual mode helpers ────────────────────────────────────────

  const selectedIds = new Set(selected.map((s) => s.questionId));
  const filtered = questions.filter(
    (q) =>
      !selectedIds.has(q.id) &&
      (q.text.toLowerCase().includes(search.toLowerCase()) ||
       q.categoryName.toLowerCase().includes(search.toLowerCase())),
  );

  function addQuestion(q: LivePickerQuestion) {
    setSelected((prev) => [
      ...prev,
      { questionId: q.id, text: q.text, categoryName: q.categoryName, difficulty: q.difficulty, durationSeconds: 10 },
    ]);
  }

  function removeQuestion(id: string) {
    setSelected((prev) => prev.filter((s) => s.questionId !== id));
  }

  function moveUp(idx: number) {
    if (idx === 0) return;
    setSelected((prev) => {
      const next = [...prev]; [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]; return next;
    });
  }

  function moveDown(idx: number) {
    setSelected((prev) => {
      if (idx >= prev.length - 1) return prev;
      const next = [...prev]; [next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]; return next;
    });
  }

  function setDuration(idx: number, val: number) {
    setSelected((prev) => prev.map((s, i) => i === idx ? { ...s, durationSeconds: val } : s));
  }

  // ── Random mode helpers ────────────────────────────────────────

  function toggleCat(id: string) {
    setRandomCats((prev) => prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]);
  }

  function toggleDiff(d: string) {
    setRandomDiffs((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]);
  }

  // ── Submit ─────────────────────────────────────────────────────

  function handleSubmit() {
    setServerError("");

    // Автомат эхлэлт сонгосон бол цаг заавал + ирээдүйд байх ёстой (сервер бас шалгана)
    let scheduled: string | null = null;
    if (autoStart) {
      if (!scheduledStartAt) { toast.error("Автоматаар эхлэх цагийг сонгоно уу."); return; }
      if (new Date(scheduledStartAt).getTime() <= Date.now()) {
        toast.error("Эхлэх цаг ирээдүйд байх ёстой."); return;
      }
      scheduled = scheduledStartAt;
    }

    if (selectionMode === "random") {
      if (randomDiffs.length === 0) { toast.error("Хамгийн багадаа 1 хүндрэл сонгоно уу."); return; }
      // Send only criteria — server picks questions randomly (client never sees which ones)
      start(async () => {
        const res = await createLiveSession({
          quizId,
          selectionMode:    "random",
          participantLimit: limitValue,
          hostPlays,
          scheduledStartAt: scheduled,
          categoryIds:      randomCats,
          difficulties:     randomDiffs as ("easy" | "medium" | "hard")[],
          count:            randomCount,
          durationSeconds:  randomDuration,
        });
        if (!res.ok) { setServerError(res.error); toast.error(res.error); return; }
        toast.success("Уралдааны сесс үүслээ. Оролцогчид нэгдэж байна...");
        router.push(`/quiz/live/${res.data.sessionId}`);
      });
    } else {
      if (selected.length === 0) { toast.error("Хамгийн багадаа 1 асуулт сонгоно уу."); return; }
      start(async () => {
        const res = await createLiveSession({
          quizId,
          selectionMode:    "manual",
          participantLimit: limitValue,
          hostPlays,
          scheduledStartAt: scheduled,
          questions:        selected.map((s, i) => ({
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
  }

  // ── Render ─────────────────────────────────────────────────────

  return (
    <div className="space-y-6">
      {serverError && (
        <div className="rounded-lg bg-destructive/10 border border-destructive/20 px-4 py-3 text-sm text-destructive">
          {serverError}
        </div>
      )}

      {/* Selection mode picker */}
      <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-sm font-medium text-foreground mb-3">Асуулт сонгох арга</p>
        <div className="flex gap-4">
          {(["manual", "random"] as const).map((m) => (
            <label key={m} className={[
              "flex-1 flex items-center gap-3 rounded-xl border-2 p-4 cursor-pointer transition-all",
              selectionMode === m
                ? "border-violet-500 bg-violet-50 dark:bg-violet-950/30"
                : "border-border hover:border-border/70",
            ].join(" ")}>
              <input
                type="radio"
                name="selectionMode"
                value={m}
                checked={selectionMode === m}
                onChange={() => setSelectionMode(m)}
                className="accent-violet-600"
              />
              <div>
                <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                  {m === "manual" ? <><ChevronUp className="h-3.5 w-3.5 rotate-90 opacity-0 hidden" />Гараар сонгох</> : <><Shuffle className="h-3.5 w-3.5" />Санамсаргүй сан</>}
                </p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {m === "manual"
                    ? "Тодорхой асуулт + дараалал + хугацаа тохируулна"
                    : "Ангилал/хүндрэлээр шүүж санамсаргүй сонгоно"}
                </p>
              </div>
            </label>
          ))}
        </div>
      </div>

      {/* Random mode */}
      {selectionMode === "random" && (
        <div className="rounded-xl border border-border bg-card p-6 space-y-5">
          <h2 className="text-sm font-semibold text-foreground">Санамсаргүй сонголтын тохиргоо</h2>

          {/* Categories */}
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Ангилал <span className="text-muted-foreground font-normal">(сонгоогүй бол бүгд)</span></p>
            <div className="flex flex-wrap gap-2">
              {allCategories.map((c) => (
                <label key={c.id} className={[
                  "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs cursor-pointer transition-colors",
                  randomCats.includes(c.id)
                    ? "border-violet-500 bg-violet-50 text-violet-700 dark:bg-violet-950/30 dark:text-violet-400"
                    : "border-border text-muted-foreground hover:border-border/70",
                ].join(" ")}>
                  <input
                    type="checkbox"
                    checked={randomCats.includes(c.id)}
                    onChange={() => toggleCat(c.id)}
                    className="accent-violet-600"
                  />
                  {c.name}
                </label>
              ))}
            </div>
          </div>

          {/* Difficulties */}
          <div className="space-y-2">
            <p className="text-sm font-medium text-foreground">Хүндрэл</p>
            <div className="flex gap-3">
              {(["easy", "medium", "hard"] as const).map((d) => (
                <label key={d} className={[
                  "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs cursor-pointer transition-colors",
                  randomDiffs.includes(d)
                    ? DIFF_COLORS[d]?.replace("bg-", "border-").split(" ")[0] + " " + DIFF_COLORS[d]
                    : "border-border text-muted-foreground",
                ].join(" ")}>
                  <input
                    type="checkbox"
                    checked={randomDiffs.includes(d)}
                    onChange={() => toggleDiff(d)}
                    className="accent-current"
                  />
                  {QUIZ_DIFFICULTY_LABELS[d as QuizDifficulty]}
                </label>
              ))}
            </div>
          </div>

          {/* Count + Duration */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">
                Асуултын тоо
                <span className="ml-2 text-xs text-muted-foreground font-normal">
                  (сангаас {randomPool.length} боломжтой)
                </span>
              </label>
              <input
                type="number"
                min={1}
                max={randomPool.length || 1}
                value={randomCount}
                onChange={(e) => setRandomCount(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {randomPool.length > 0 && randomCount > randomPool.length && (
                <p className="text-xs text-amber-600">Сангаас бага байна, {randomPool.length} болно.</p>
              )}
            </div>
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Асуулт бүрийн хугацаа</label>
              <select
                value={randomDuration}
                onChange={(e) => setRandomDuration(Number(e.target.value))}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                {DURATION_OPTIONS.map((sec) => (
                  <option key={sec} value={sec}>{sec} сек</option>
                ))}
              </select>
            </div>
          </div>

          <div className="rounded-lg bg-violet-50 dark:bg-violet-950/20 border border-violet-200 dark:border-violet-800 px-4 py-3 text-sm text-violet-700 dark:text-violet-400">
            Нийт <strong>{Math.min(randomCount, randomPool.length)}</strong> асуулт — хугацаа бүр{" "}
            <strong>{randomDuration} сек</strong> · нийт ≈{" "}
            <strong>{Math.round(Math.min(randomCount, randomPool.length) * randomDuration / 60)} мин</strong>
          </div>
        </div>
      )}

      {/* Manual mode */}
      {selectionMode === "manual" && (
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

            {selected.length === 0 ? (
              <div className="rounded-xl border-2 border-dashed border-border p-8 text-center">
                <p className="text-sm text-muted-foreground">Зүүн талаас асуулт нэмнэ үү.</p>
              </div>
            ) : (
              <div className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="divide-y divide-border max-h-[480px] overflow-y-auto">
                  {selected.map((s, idx) => (
                    <div key={s.questionId} className="flex items-start gap-2 p-3">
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
                        <div className="flex items-center gap-2 mt-2">
                          <label className="text-xs text-muted-foreground shrink-0">Хугацаа:</label>
                          <select
                            value={s.durationSeconds}
                            onChange={(e) => setDuration(idx, Number(e.target.value))}
                            className="text-xs rounded border border-input bg-background px-2 py-1 outline-none focus:ring-1 focus:ring-ring"
                          >
                            {DURATION_OPTIONS.map((sec) => (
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
          </div>
        </div>
      )}

      {/* Оролцогчийн лимит (soft cap) */}
      <div className="rounded-xl border border-border bg-card p-4">
        <label className="text-sm font-medium text-foreground flex items-center gap-1.5">
          <Users className="h-4 w-4 text-muted-foreground" />
          Оролцогчийн лимит
          <span className="text-xs text-muted-foreground font-normal">(сонголтоор — хоосон бол хязгааргүй)</span>
        </label>
        <input
          type="number"
          min={1}
          max={500}
          value={participantLimit}
          onChange={(e) => setParticipantLimit(e.target.value)}
          placeholder="Хязгааргүй"
          className="mt-2 w-40 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
        <p className="mt-1.5 text-xs text-muted-foreground">
          Лимит дүүрсэн ч уралдааныг эхлүүлж болно — зөвхөн шинэ бүртгэл хаагдана.
        </p>
      </div>

      {/* Зохион байгуулагч оролцох эсэх */}
      <div className="rounded-xl border border-border bg-card p-4">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={hostPlays}
            onChange={(e) => setHostPlays(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-violet-600"
          />
          <span>
            <span className="text-sm font-medium text-foreground flex items-center gap-1.5">
              <UserCheck className="h-4 w-4 text-muted-foreground" />
              Би өөрөө оролцоно
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              Сонгосон бол та оролцогчоор нэгдэнэ. Сонгоогүй бол зөвхөн зохион байгуулагч
              (оноогүй, леадербордод харагдахгүй).
            </span>
          </span>
        </label>
      </div>

      {/* Автомат эхлэлт (сервер талаас) */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={autoStart}
            onChange={(e) => setAutoStart(e.target.checked)}
            className="mt-0.5 h-4 w-4 accent-violet-600"
          />
          <span>
            <span className="text-sm font-medium text-foreground flex items-center gap-1.5">
              <CalendarClock className="h-4 w-4 text-muted-foreground" />
              Тогтоосон цагт автоматаар эхлэх
            </span>
            <span className="mt-1 block text-xs text-muted-foreground">
              Сонгосон цагт сервер талаас автоматаар эхэлнэ — бүх оролцогч яг нэг мөчид эхэлнэ.
              Сонгоогүй бол гараар "Уралдаан эхлүүлэх" товчоор эхэлнэ.
            </span>
          </span>
        </label>
        {autoStart && (
          <input
            type="datetime-local"
            value={scheduledStartAt}
            onChange={(e) => setScheduledStartAt(e.target.value)}
            className="w-64 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        )}
      </div>

      {/* Submit */}
      <button
        onClick={handleSubmit}
        disabled={isPending}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed transition-all shadow-sm"
      >
        <Zap className="h-4 w-4" />
        {isPending
          ? "Үүсгэж байна..."
          : selectionMode === "random"
            ? `Уралдаан эхлэх (${Math.min(randomCount, randomPool.length)} санамсаргүй асуулт)`
            : `Уралдаан эхлэх (${selected.length} асуулт)`}
      </button>
    </div>
  );
}
