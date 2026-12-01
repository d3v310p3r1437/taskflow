"use client";

import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Search, Plus, X, ChevronUp, ChevronDown, Shuffle, Zap, BookOpen, GraduationCap, ShieldCheck, UserCheck } from "lucide-react";
import { CompositionBuilder } from "./CompositionBuilder";
import { AudienceSelector } from "@/components/shared/AudienceSelector";
import { createQuiz, publishQuiz, updateQuiz } from "@/server/actions/quiz";
import { createLiveSession } from "@/server/actions/quiz-live";
import type { QuizEditData } from "@/server/actions/quiz";
import {
  QUIZ_RESULT_VISIBILITY_LABELS,
  QUIZ_DIFFICULTY_LABELS,
  type QuizAudienceType,
  type QuizDifficulty,
} from "@/db/schema/quiz";
import type { CategoryListItem } from "@/server/actions/quiz-questions";
import type { QuizTargetOption, LivePickerQuestion } from "@/server/actions/quiz";
import type { QuizCompositionRowInput } from "@/lib/validators/quiz";

interface SelectedQuestion {
  questionId:      string;
  text:            string;
  categoryName:    string;
  difficulty:      string;
  durationSeconds: number;
}

interface Props {
  categories: CategoryListItem[];
  units:      QuizTargetOption[];
  positions:  QuizTargetOption[];
  users:      QuizTargetOption[];
  questions:  LivePickerQuestion[];
  /** When set, the form edits an existing draft instead of creating a new quiz. */
  initial?:   QuizEditData;
}

const DIFF_COLORS: Record<string, string> = {
  easy:   "bg-success-subtle text-success-emphasis",
  medium: "bg-warning-subtle text-warning-emphasis",
  hard:   "bg-danger-subtle text-danger-emphasis",
};

const DURATION_OPTIONS = [10, 15, 20, 30, 45, 60, 90, 120];

export function QuizForm({ categories, units, positions, users, questions, initial }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const isEdit = !!initial;

  // ── Quiz metadata state ────────────────────────────────────────
  const [title,              setTitle]              = useState(initial?.title ?? "");
  const [description,        setDescription]        = useState(initial?.description ?? "");
  const [audienceType,       setAudienceType]       = useState<QuizAudienceType>(initial?.audienceType ?? "all");
  const [targetIds,          setTargetIds]          = useState<string[]>(initial?.targetIds ?? []);
  const [availableFrom,      setAvailableFrom]      = useState(initial?.availableFrom ?? "");
  const [availableTo,        setAvailableTo]        = useState(initial?.availableTo ?? "");
  const [durationMinutes,    setDurationMinutes]    = useState(initial?.durationMinutes ?? 30);
  const [passThreshold,      setPassThreshold]      = useState(initial?.passThreshold ?? 80);
  const [maxAttempts,        setMaxAttempts]        = useState(initial?.maxAttempts ?? 2);
  const [resultVisibility,   setResultVisibility]   = useState<"answers" | "score_only">(initial?.resultVisibility ?? "score_only");
  const [certificateEnabled, setCertificateEnabled] = useState(initial?.certificateEnabled ?? false);
  const [compositions,       setCompositions]       = useState<QuizCompositionRowInput[]>(initial?.compositions ?? []);

  const [mode,            setMode]            = useState<"standard" | "live" | "practice" | "compliance">(initial?.mode ?? "standard");
  const [liveStartType,   setLiveStartType]   = useState<"manual" | "scheduled">(initial?.liveStartType ?? "manual");
  const [liveScheduledAt, setLiveScheduledAt] = useState(initial?.liveScheduledAt ?? "");
  const [complianceDueAt, setComplianceDueAt] = useState(initial?.complianceDueAt ?? "");
  const [complianceGraceDays, setComplianceGraceDays] = useState<number>(initial?.complianceGraceDays ?? 14);

  // Практис: хугацааны интервал сонголтоор (default нь үргэлж нээлттэй)
  const [practiceLimited, setPracticeLimited] = useState<boolean>(
    initial?.mode === "practice" && !!initial.availableFrom,
  );

  // ── Question selection state (live mode) ──────────────────────
  const [selectionMode,   setSelectionMode]   = useState<"manual" | "random">("manual");
  const [search,          setSearch]          = useState("");
  const [selected,        setSelected]        = useState<SelectedQuestion[]>([]);
  const [randomCats,      setRandomCats]      = useState<string[]>([]);
  const [randomDiffs,     setRandomDiffs]     = useState<string[]>(["easy", "medium", "hard"]);
  const [randomCount,     setRandomCount]     = useState(30);
  const [randomDuration,  setRandomDuration]  = useState(10);
  // Оролцогчийн лимит (soft cap) — live горимд. Хоосон бол хязгааргүй.
  const [participantLimit, setParticipantLimit] = useState("");
  const [hostPlays,        setHostPlays]        = useState(true);

  const [errors,      setErrors]      = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");

  const isLive       = mode === "live";
  const isPractice   = mode === "practice";
  const isStandard   = mode === "standard";
  const isCompliance = mode === "compliance";

  // ── Question selection memos ───────────────────────────────────
  const allCategories = useMemo(() => {
    const map = new Map<string, string>();
    for (const q of questions) map.set(q.categoryId, q.categoryName);
    return [...map.entries()].map(([id, name]) => ({ id, name }));
  }, [questions]);

  const randomPool = useMemo(() =>
    questions.filter(
      (q) =>
        (randomCats.length === 0 || randomCats.includes(q.categoryId)) &&
        randomDiffs.includes(q.difficulty),
    ),
    [questions, randomCats, randomDiffs],
  );

  const selectedIds = useMemo(() => new Set(selected.map((s) => s.questionId)), [selected]);
  const filtered = useMemo(() =>
    questions.filter(
      (q) =>
        !selectedIds.has(q.id) &&
        (q.text.toLowerCase().includes(search.toLowerCase()) ||
         q.categoryName.toLowerCase().includes(search.toLowerCase())),
    ),
    [questions, selectedIds, search],
  );

  // ── Manual selection helpers ───────────────────────────────────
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

  // ── Random selection helpers ───────────────────────────────────
  function toggleCat(id: string) {
    setRandomCats((prev) => prev.includes(id) ? prev.filter((c) => c !== id) : [...prev, id]);
  }

  function toggleDiff(d: string) {
    setRandomDiffs((prev) => prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d]);
  }

  // ── Validate ───────────────────────────────────────────────────
  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "Гарчиг бөглөнө үү.";

    if (isStandard) {
      if (!availableFrom) errs.availableFrom = "Эхлэх хугацаа бөглөнө үү.";
      if (!availableTo)   errs.availableTo   = "Дуусах хугацаа бөглөнө үү.";
      if (availableFrom && availableTo && new Date(availableTo) <= new Date(availableFrom)) {
        errs.availableTo = "Дуусах хугацаа эхлэх хугацаанаас хойш байх ёстой.";
      }
      if (durationMinutes < 5) errs.durationMinutes = "Үргэлжлэх хугацаа хамгийн багадаа 5 минут байна.";
    }

    if (isPractice && practiceLimited) {
      if (!availableFrom) errs.availableFrom = "Эхлэх хугацаа бөглөнө үү.";
      if (!availableTo)   errs.availableTo   = "Дуусах хугацаа бөглөнө үү.";
      if (availableFrom && availableTo && new Date(availableTo) <= new Date(availableFrom)) {
        errs.availableTo = "Дуусах хугацаа эхлэх хугацаанаас хойш байх ёстой.";
      }
    }

    if (isCompliance) {
      if (!complianceDueAt) {
        errs.complianceDueAt = "Тэнцэх эцсийн хугацаа бөглөнө үү.";
      } else if (new Date(complianceDueAt) <= new Date()) {
        errs.complianceDueAt = "Тэнцэх эцсийн хугацаа ирээдүйд байх ёстой.";
      }
      if (!Number.isInteger(complianceGraceDays) || complianceGraceDays < 1 || complianceGraceDays > 365) {
        errs.complianceGraceDays = "1–365 хоног оруулна уу.";
      }
      if (durationMinutes < 5) errs.durationMinutes = "Үргэлжлэх хугацаа хамгийн багадаа 5 минут байна.";
    }

    // Найрлага стандарт ба дадлагад заавал (уралдаанд асуулт сесс дээр)
    if (!isLive && compositions.length === 0) {
      errs.compositions = "Хамгийн багадаа 1 найрлага оруулна уу.";
    }

    if (isLive) {
      if (liveStartType === "scheduled") {
        if (!liveScheduledAt) {
          errs.liveScheduledAt = "Эхлэх цаг бөглөнө үү.";
        } else if (new Date(liveScheduledAt) <= new Date()) {
          errs.liveScheduledAt = "Эхлэх цаг ирээдүйн цаг байх ёстой.";
        }
      }
      // Question selection only matters for the one-shot create flow — editing
      // a draft live quiz changes metadata only (questions belong to sessions).
      if (!isEdit) {
        if (selectionMode === "manual" && selected.length === 0) {
          errs.questions = "Хамгийн багадаа 1 асуулт сонгоно уу.";
        }
        if (selectionMode === "random" && randomDiffs.length === 0) {
          errs.questions = "Хамгийн багадаа 1 хүндрэлийн түвшин сонгоно уу.";
        }
      }
    }

    if (audienceType !== "all" && targetIds.length === 0) errs.targetIds = "Зорилтот хүрээ сонгоно уу.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  // ── Submit ─────────────────────────────────────────────────────
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setServerError("");

    // Үргэлж нээлттэй sentinel (live + хязгааргүй практис)
    const nowIso  = new Date().toISOString();
    const to2099  = new Date("2099-12-31").toISOString();
    const openWindow = isLive || isCompliance || (isPractice && !practiceLimited);

    const payload = {
      title:              title.trim(),
      description:        description.trim() || undefined,
      audienceType,
      targetIds,
      availableFrom:      openWindow ? nowIso : availableFrom,
      availableTo:        openWindow ? to2099 : availableTo,
      durationMinutes:    isLive ? 5 : isPractice ? 0 : durationMinutes,
      passThreshold,
      maxAttempts,
      resultVisibility,
      certificateEnabled: isStandard || isCompliance ? certificateEnabled : false,
      mode,
      liveStartType,
      liveScheduledAt:    isLive && liveStartType === "scheduled" ? liveScheduledAt : undefined,
      complianceDueAt:    isCompliance ? complianceDueAt : undefined,
      complianceGraceDays: isCompliance ? complianceGraceDays : undefined,
      compositions:       isLive ? [] : compositions,
    };

    start(async () => {
      // ── Edit mode: save the draft in place, no session creation ──
      if (isEdit) {
        const res = await updateQuiz(initial!.id, payload);
        if (!res.ok) {
          if (res.fieldErrors) setErrors({ ...res.fieldErrors });
          setServerError(res.error);
          return;
        }
        toast.success("Тест шинэчлэгдлээ.");
        router.push(`/quiz/manage/${initial!.id}`);
        return;
      }

      const quizRes = await createQuiz(payload);

      if (!quizRes.ok) {
        if (quizRes.fieldErrors) {
          const mapped: Record<string, string> = {};
          for (const [k, v] of Object.entries(quizRes.fieldErrors)) mapped[k] = v;
          setErrors(mapped);
        }
        setServerError(quizRes.error);
        return;
      }

      // Standard mode: redirect to manage list
      if (!isLive) {
        toast.success("Тест амжилттай үүслээ.");
        router.push("/quiz/manage");
        return;
      }

      // Live mode: publish the quiz first (createLiveSession requires published),
      // then create the session with the selected questions.
      const pubRes = await publishQuiz(quizRes.data.id);
      if (!pubRes.ok) {
        setServerError(pubRes.error);
        toast.error(pubRes.error);
        return;
      }

      const limitValue = participantLimit.trim() === "" ? null : Math.min(500, Math.max(1, parseInt(participantLimit) || 1));
      // Автомат эхлэлт: quiz-ийн "Тогтоосон цагт эхлэх" тохиргоог session-ийн scheduledStartAt-д
      // дамжуулна — сервер (tick) тэр цагт автоматаар эхлүүлнэ. validate() ирээдүйн цаг эсэхийг шалгасан.
      const sessionScheduledStartAt =
        liveStartType === "scheduled" && liveScheduledAt ? liveScheduledAt : null;
      const sessionInput =
        selectionMode === "random"
          ? {
              quizId:           quizRes.data.id,
              selectionMode:    "random" as const,
              participantLimit: limitValue,
              hostPlays,
              scheduledStartAt: sessionScheduledStartAt,
              categoryIds:      randomCats,
              difficulties:     randomDiffs as ("easy" | "medium" | "hard")[],
              count:            randomCount,
              durationSeconds:  randomDuration,
            }
          : {
              quizId:           quizRes.data.id,
              selectionMode:    "manual" as const,
              participantLimit: limitValue,
              hostPlays,
              scheduledStartAt: sessionScheduledStartAt,
              questions:        selected.map((s, i) => ({
                questionId:      s.questionId,
                sortOrder:       i,
                durationSeconds: s.durationSeconds,
              })),
            };

      const sessionRes = await createLiveSession(sessionInput);
      if (!sessionRes.ok) {
        setServerError(sessionRes.error);
        toast.error(sessionRes.error);
        return;
      }

      toast.success("Уралдааны сесс үүслээ. Оролцогчид нэгдэж байна...");
      router.push(`/quiz/live/${sessionRes.data.sessionId}`);
    });
  }

  // ── Render ─────────────────────────────────────────────────────
  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-3xl">
      {serverError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {serverError}
        </div>
      )}

      {/* 0. Горим сонгох */}
      <section className="rounded-xl border border-border bg-card p-4">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <button
            type="button"
            onClick={() => setMode("standard")}
            className={[
              "flex-1 flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all text-sm font-medium",
              mode === "standard"
                ? "border-primary bg-primary/5 text-primary"
                : "border-border bg-transparent text-muted-foreground hover:border-border/80",
            ].join(" ")}
          >
            <BookOpen className="h-5 w-5" />
            Энгийн тест
            <span className="text-xs font-normal opacity-70">Асуулт санамсаргүй · хувийн горим</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("live")}
            className={[
              "flex-1 flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all text-sm font-medium",
              mode === "live"
                ? "border-chart-3 bg-chart-3/15 text-chart-3"
                : "border-border bg-transparent text-muted-foreground hover:border-border/80",
            ].join(" ")}
          >
            <Zap className="h-5 w-5" />
            Уралдааны горим
            <span className="text-xs font-normal opacity-70">Синхрон · хурдны оноо · leaderboard</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("practice")}
            className={[
              "flex-1 flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all text-sm font-medium",
              mode === "practice"
                ? "border-success bg-success-subtle text-success-emphasis"
                : "border-border bg-transparent text-muted-foreground hover:border-border/80",
            ].join(" ")}
          >
            <GraduationCap className="h-5 w-5" />
            Дадлагын горим
            <span className="text-xs font-normal opacity-70">Сурах · хязгааргүй · шууд хариу</span>
          </button>
          <button
            type="button"
            onClick={() => setMode("compliance")}
            className={[
              "flex-1 flex flex-col items-center gap-2 rounded-xl border-2 p-4 transition-all text-sm font-medium",
              mode === "compliance"
                ? "border-danger bg-danger-subtle text-danger-emphasis"
                : "border-border bg-transparent text-muted-foreground hover:border-border/80",
            ].join(" ")}
          >
            <ShieldCheck className="h-5 w-5" />
            Заавал (compliance)
            <span className="text-xs font-normal opacity-70">Тэнцтэл систем хаагдана · хязгааргүй</span>
          </button>
        </div>
      </section>

      {/* 1. Үндсэн мэдээлэл */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-5">
        <h2 className="text-sm font-semibold text-foreground">Үндсэн мэдээлэл</h2>

        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-foreground">Гарчиг <span className="text-destructive">*</span></label>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Тестийн нэр..."
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
          {errors.title && <p className="text-xs text-destructive">{errors.title}</p>}
        </div>

        <div className="space-y-1.5">
          <label className="block text-sm font-medium text-foreground">Тайлбар</label>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Тестийн тайлбар (заавал биш)..."
            rows={3}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </section>

      {/* Live: эхлэх төрөл */}
      {isLive && (
        <section className="rounded-xl border border-chart-3/30 bg-chart-3/50 p-6 space-y-4">
          <h2 className="text-sm font-semibold text-foreground">Уралдааны эхлэл</h2>
          <div className="flex gap-4">
            {(["manual", "scheduled"] as const).map((v) => (
              <label key={v} className="flex items-center gap-2 cursor-pointer">
                <input
                  type="radio"
                  value={v}
                  checked={liveStartType === v}
                  onChange={() => setLiveStartType(v)}
                  className="accent-chart-3"
                />
                <span className="text-sm text-foreground">
                  {v === "manual" ? "Гар (зохион байгуулагч эхлүүлэх)" : "Автомат (тогтоосон цагт)"}
                </span>
              </label>
            ))}
          </div>
          {liveStartType === "scheduled" && (
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground">Автомат эхлэх цаг</label>
              <input
                type="datetime-local"
                value={liveScheduledAt}
                onChange={(e) => setLiveScheduledAt(e.target.value)}
                min={new Date(Date.now() + 60_000).toISOString().slice(0, 16)}
                className="rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {errors.liveScheduledAt && <p className="text-xs text-destructive">{errors.liveScheduledAt}</p>}
            </div>
          )}
        </section>
      )}

      {/* 2-practice. Хугацаа — дадлагын горим (сонголтоор) */}
      {isPractice && (
        <section className="rounded-xl border border-success/30 bg-success-subtle/50 p-6 space-y-4">
          <h2 className="text-sm font-semibold text-foreground">Хугацаа</h2>
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={practiceLimited}
              onChange={(e) => setPracticeLimited(e.target.checked)}
              className="accent-success h-4 w-4"
            />
            <div>
              <p className="text-sm font-medium text-foreground">Хугацаа хязгаарлах</p>
              <p className="text-xs text-muted-foreground">
                Идэвхгүй бол дадлага үргэлж нээлттэй (хязгааргүй).
              </p>
            </div>
          </label>
          {practiceLimited && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-foreground">Эхлэх огноо <span className="text-destructive">*</span></label>
                <input
                  aria-label="Эхлэх огноо"
                  type="datetime-local"
                  value={availableFrom}
                  onChange={(e) => setAvailableFrom(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                {errors.availableFrom && <p className="text-xs text-destructive">{errors.availableFrom}</p>}
              </div>
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-foreground">Дуусах огноо <span className="text-destructive">*</span></label>
                <input
                  aria-label="Дуусах огноо"
                  type="datetime-local"
                  value={availableTo}
                  onChange={(e) => setAvailableTo(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
                {errors.availableTo && <p className="text-xs text-destructive">{errors.availableTo}</p>}
              </div>
            </div>
          )}
        </section>
      )}

      {/* 2-compliance. Заавал тестийн хугацаа + тэнцэх эцсийн хугацаа */}
      {isCompliance && (
        <section className="rounded-xl border border-danger/30 bg-danger-subtle/50 p-6 space-y-4">
          <h2 className="text-sm font-semibold text-foreground">Заавал тестийн хугацаа</h2>
          <p className="text-xs text-muted-foreground">
            Тэнцэх эцсийн хугацаа хэтэрсэн ба тэнцээгүй ажилтан системд хандах боломжгүй болж,
            зөвхөн энэ тестийг өгөх боломжтой болно. Тэнцтэл дахин өгөх боломж нээлттэй (хязгааргүй).
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground">Тэнцэх эцсийн хугацаа <span className="text-destructive">*</span></label>
              <input
                aria-label="Тэнцэх эцсийн хугацаа"
                type="datetime-local"
                value={complianceDueAt}
                onChange={(e) => setComplianceDueAt(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {errors.complianceDueAt && <p className="text-xs text-destructive">{errors.complianceDueAt}</p>}
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground">Шинэ ажилтанд өгөх хугацаа (хоног) <span className="text-destructive">*</span></label>
              <input
                aria-label="Шинэ ажилтанд өгөх хугацаа (хоног)"
                type="number"
                min={1}
                max={365}
                value={complianceGraceDays}
                onChange={(e) => setComplianceGraceDays(Number(e.target.value))}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <p className="text-xs text-muted-foreground">Дараа нь ажилд орсон ажилтан автоматаар хамрагдах ба хугацаа нь ажилд орсон өдрөөс эхэлнэ.</p>
              {errors.complianceGraceDays && <p className="text-xs text-destructive">{errors.complianceGraceDays}</p>}
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground">Үргэлжлэх хугацаа (минут) <span className="text-destructive">*</span></label>
              <input
                aria-label="Үргэлжлэх хугацаа (минут)"
                type="number"
                min={5}
                max={480}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(parseInt(e.target.value) || 30)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {errors.durationMinutes && <p className="text-xs text-destructive">{errors.durationMinutes}</p>}
            </div>
          </div>
        </section>
      )}

      {/* 2. Хугацаа — зөвхөн стандарт горим */}
      {isStandard && (
        <section className="rounded-xl border border-border bg-card p-6 space-y-5">
          <h2 className="text-sm font-semibold text-foreground">Хугацааны тохиргоо</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground">Эхлэх огноо <span className="text-destructive">*</span></label>
              <input
                aria-label="Эхлэх огноо"
                type="datetime-local"
                value={availableFrom}
                onChange={(e) => setAvailableFrom(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {errors.availableFrom && <p className="text-xs text-destructive">{errors.availableFrom}</p>}
            </div>
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground">Дуусах огноо <span className="text-destructive">*</span></label>
              <input
                aria-label="Дуусах огноо"
                type="datetime-local"
                value={availableTo}
                onChange={(e) => setAvailableTo(e.target.value)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {errors.availableTo && <p className="text-xs text-destructive">{errors.availableTo}</p>}
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">Үргэлжлэх хугацаа (минут) <span className="text-destructive">*</span></label>
            <input
              aria-label="Үргэлжлэх хугацаа (минут)"
              type="number"
              min={5}
              max={480}
              value={durationMinutes}
              onChange={(e) => setDurationMinutes(parseInt(e.target.value) || 30)}
              className="w-32 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <p className="text-xs text-muted-foreground">Тест эхэлснээс хойш тоолно.</p>
            {errors.durationMinutes && <p className="text-xs text-destructive">{errors.durationMinutes}</p>}
          </div>
        </section>
      )}

      {/* 3. Тохиргоо — стандарт ба заавал горим */}
      {(isStandard || isCompliance) && (
        <section className="rounded-xl border border-border bg-card p-6 space-y-5">
          <h2 className="text-sm font-semibold text-foreground">Тестийн тохиргоо</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="block text-sm font-medium text-foreground">Тэнцэх босго (%)</label>
              <input
                aria-label="Тэнцэх босго (%)"
                type="number"
                min={1}
                max={100}
                value={passThreshold}
                onChange={(e) => setPassThreshold(parseInt(e.target.value) || 80)}
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            </div>
            {/* Оролдлогын тоо — compliance үед хязгааргүй тул нуугдана */}
            {isStandard && (
              <div className="space-y-1.5">
                <label className="block text-sm font-medium text-foreground">Оролдлогын тоо</label>
                <input
                  aria-label="Оролдлогын тоо"
                  type="number"
                  min={1}
                  max={5}
                  value={maxAttempts}
                  onChange={(e) => setMaxAttempts(parseInt(e.target.value) || 2)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">Үр дүн харагдах байдал</label>
            <div className="flex gap-3">
              {(["answers", "score_only"] as const).map((v) => (
                <label key={v} className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="radio"
                    value={v}
                    checked={resultVisibility === v}
                    onChange={() => setResultVisibility(v)}
                    className="accent-primary"
                  />
                  <span className="text-sm text-foreground">{QUIZ_RESULT_VISIBILITY_LABELS[v]}</span>
                </label>
              ))}
            </div>
          </div>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={certificateEnabled}
              onChange={(e) => setCertificateEnabled(e.target.checked)}
              className="accent-primary h-4 w-4"
            />
            <div>
              <p className="text-sm font-medium text-foreground">Гэрчилгээ олгох</p>
              <p className="text-xs text-muted-foreground">Тэнцсэн ажилтанд PDF гэрчилгээ татах боломж олгоно.</p>
            </div>
          </label>
        </section>
      )}

      {/* 4. Хамрагдах хүрээ */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Хамрагдах хүрээ</h2>
        <AudienceSelector
          audienceType={audienceType}
          targetIds={targetIds}
          units={units}
          positions={positions}
          users={users}
          onAudienceChange={setAudienceType}
          onTargetIdsChange={setTargetIds}
          error={errors.targetIds}
        />
        <p className="text-xs text-muted-foreground">
          Үүсгэх агшинд хамрагдах ажилтны жагсаалт тогтоогдоно (snapshot).
          Дараа нэмэгдсэн ажилтнуудад автоматаар оногдохгүй.
        </p>
      </section>

      {/* 5. Найрлага — зөвхөн стандарт горим */}
      {!isLive && (
        <section className="rounded-xl border border-border bg-card p-6 space-y-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Асуултын найрлага</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Ангилал / хүндрэл / тоо гэсэн комбинацийг нэмнэ. Тест эхлүүлэхэд санамсаргүй сонгоно.
            </p>
          </div>
          <CompositionBuilder
            categories={categories}
            value={compositions}
            onChange={setCompositions}
            error={errors.compositions}
          />
        </section>
      )}

      {/* 5-live. Асуулт сонгох — уралдааны горим (зөвхөн шинээр үүсгэхэд) */}
      {isLive && !isEdit && (
        <section className="rounded-xl border border-border bg-card p-6 space-y-5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">Асуулт сонгох</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Уралдаанд ашиглах асуултуудыг сонгоно уу.
            </p>
            {errors.questions && (
              <p className="text-xs text-destructive mt-1">{errors.questions}</p>
            )}
          </div>

          {/* Сонгох арга */}
          <div className="flex gap-4">
            {(["manual", "random"] as const).map((m) => (
              <label key={m} className={[
                "flex-1 flex items-center gap-3 rounded-xl border-2 p-4 cursor-pointer transition-all",
                selectionMode === m
                  ? "border-chart-3 bg-chart-3/15"
                  : "border-border hover:border-border/70",
              ].join(" ")}>
                <input
                  type="radio"
                  name="selectionMode"
                  value={m}
                  checked={selectionMode === m}
                  onChange={() => setSelectionMode(m)}
                  className="accent-chart-3"
                />
                <div>
                  <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
                    {m === "manual"
                      ? "Гараар сонгох"
                      : <><Shuffle className="h-3.5 w-3.5" />Санамсаргүй сан</>}
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {m === "manual"
                      ? "Тодорхой асуулт + дараалал + хугацаа"
                      : "Ангилал/хүндрэлээр шүүж санамсаргүй сонгоно"}
                  </p>
                </div>
              </label>
            ))}
          </div>

          {/* Оролцогчийн лимит (soft cap) */}
          <div className="space-y-1.5">
            <label className="text-sm font-medium text-foreground">
              Оролцогчийн лимит
              <span className="ml-2 text-xs text-muted-foreground font-normal">
                (сонголтоор — хоосон бол хязгааргүй)
              </span>
            </label>
            <input
              type="number"
              min={1}
              max={500}
              value={participantLimit}
              onChange={(e) => setParticipantLimit(e.target.value)}
              placeholder="Хязгааргүй"
              className="w-40 rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            <p className="text-xs text-muted-foreground">
              Лимит дүүрсэн ч уралдааныг эхлүүлж болно — зөвхөн шинэ бүртгэл хаагдана.
            </p>
          </div>

          {/* Зохион байгуулагч оролцох эсэх */}
          <label className="flex items-start gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={hostPlays}
              onChange={(e) => setHostPlays(e.target.checked)}
              className="mt-0.5 h-4 w-4 accent-chart-3"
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

          {/* Санамсаргүй горим */}
          {selectionMode === "random" && (
            <div className="space-y-5 pt-1">
              {/* Ангилал */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">
                  Ангилал <span className="text-muted-foreground font-normal">(сонгоогүй бол бүгд)</span>
                </p>
                <div className="flex flex-wrap gap-2">
                  {allCategories.length === 0 && (
                    <p className="text-xs text-muted-foreground">Ангилал олдсонгүй.</p>
                  )}
                  {allCategories.map((c) => (
                    <label key={c.id} className={[
                      "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs cursor-pointer transition-colors",
                      randomCats.includes(c.id)
                        ? "border-chart-3 bg-chart-3/15 text-chart-3"
                        : "border-border text-muted-foreground hover:border-border/70",
                    ].join(" ")}>
                      <input
                        type="checkbox"
                        checked={randomCats.includes(c.id)}
                        onChange={() => toggleCat(c.id)}
                        className="accent-chart-3"
                      />
                      {c.name}
                    </label>
                  ))}
                </div>
              </div>

              {/* Хүндрэл */}
              <div className="space-y-2">
                <p className="text-sm font-medium text-foreground">Хүндрэл</p>
                <div className="flex gap-3">
                  {(["easy", "medium", "hard"] as const).map((d) => (
                    <label key={d} className={[
                      "flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs cursor-pointer transition-colors",
                      randomDiffs.includes(d)
                        ? (DIFF_COLORS[d]?.replace("bg-", "border-").split(" ")[0] ?? "") + " " + DIFF_COLORS[d]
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

              {/* Тоо + Хугацаа */}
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
                    <p className="text-xs text-warning">Сангаас бага байна, {randomPool.length} болно.</p>
                  )}
                </div>
                <div className="space-y-1.5">
                  <label className="text-sm font-medium text-foreground">Асуулт бүрийн хугацаа</label>
                  <select
                    aria-label="Асуулт бүрийн хугацаа"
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

              <div className="rounded-lg bg-chart-3/15 border border-chart-3/30 px-4 py-3 text-sm text-chart-3">
                Нийт <strong>{Math.min(randomCount, randomPool.length)}</strong> асуулт —
                хугацаа бүр <strong>{randomDuration} сек</strong> · нийт ≈{" "}
                <strong>{Math.round(Math.min(randomCount, randomPool.length) * randomDuration / 60)} мин</strong>
              </div>
            </div>
          )}

          {/* Гараар сонгох горим */}
          {selectionMode === "manual" && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 pt-1">
              {/* Зүүн: асуултын сан */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Асуултын сан ({questions.length} асуулт)
                </h3>
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Асуулт хайх..."
                    className="w-full rounded-lg border border-input bg-background pl-9 pr-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                  />
                </div>
                <div className="rounded-xl border border-border bg-muted/20 overflow-hidden">
                  <div className="divide-y divide-border max-h-[400px] overflow-y-auto">
                    {filtered.length === 0 && (
                      <p className="text-sm text-muted-foreground text-center py-8">
                        {search ? "Хайлтад тохирсон асуулт олдсонгүй." : questions.length === 0 ? "Асуултын сан хоосон байна." : "Бүх асуулт сонгогдсон байна."}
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
                          type="button"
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

              {/* Баруун: сонгосон асуулт */}
              <div className="space-y-3">
                <h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">
                  Сонгосон асуулт ({selected.length})
                </h3>
                {selected.length === 0 ? (
                  <div className="rounded-xl border-2 border-dashed border-border p-8 text-center">
                    <p className="text-sm text-muted-foreground">Зүүн талаас асуулт нэмнэ үү.</p>
                  </div>
                ) : (
                  <div className="rounded-xl border border-border bg-muted/20 overflow-hidden">
                    <div className="divide-y divide-border max-h-[400px] overflow-y-auto">
                      {selected.map((s, idx) => (
                        <div key={s.questionId} className="flex items-start gap-2 p-3">
                          <div className="flex flex-col gap-0.5 shrink-0 mt-0.5">
                            <button
                              type="button"
                              onClick={() => moveUp(idx)}
                              disabled={idx === 0}
                              className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                            >
                              <ChevronUp className="h-3.5 w-3.5" />
                            </button>
                            <span className="text-xs text-muted-foreground text-center w-5">{idx + 1}</span>
                            <button
                              type="button"
                              onClick={() => moveDown(idx)}
                              disabled={idx === selected.length - 1}
                              className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-30"
                            >
                              <ChevronDown className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-sm font-medium text-foreground line-clamp-2">{s.text}</p>
                            <p className="text-xs text-muted-foreground mt-0.5">{s.categoryName}</p>
                            <div className="flex items-center gap-2 mt-2">
                              <label className="text-xs text-muted-foreground shrink-0">Хугацаа:</label>
                              <select
                                aria-label="Хугацаа"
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
                          <button
                            type="button"
                            onClick={() => removeQuestion(s.questionId)}
                            className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:text-destructive hover:bg-muted transition-colors mt-0.5"
                          >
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
        </section>
      )}

      {/* Actions */}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {isPending
            ? (isLive && !isEdit ? "Уралдаан эхлүүлж байна..." : "Хадгалж байна...")
            : isEdit
              ? "Хадгалах"
              : isLive
                ? <><Zap className="h-4 w-4" />Уралдаан эхлэх</>
                : "Ноорог хадгалах"}
        </button>
        <a
          href="/quiz/manage"
          className="inline-flex items-center rounded-lg border border-border px-6 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          Цуцлах
        </a>
      </div>
    </form>
  );
}
