"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { CompositionBuilder } from "./CompositionBuilder";
import { QuizAudienceSelector } from "./QuizAudienceSelector";
import { createQuiz } from "@/server/actions/quiz";
import { QUIZ_RESULT_VISIBILITY_LABELS, type QuizAudienceType } from "@/db/schema/quiz";
import type { CategoryListItem } from "@/server/actions/quiz-questions";
import type { QuizTargetOption } from "@/server/actions/quiz";
import type { QuizCompositionRowInput } from "@/lib/validators/quiz";

interface Props {
  categories: CategoryListItem[];
  units:      QuizTargetOption[];
  positions:  QuizTargetOption[];
  users:      QuizTargetOption[];
}

export function QuizForm({ categories, units, positions, users }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();

  // Form state
  const [title,              setTitle]              = useState("");
  const [description,        setDescription]        = useState("");
  const [audienceType,       setAudienceType]       = useState<QuizAudienceType>("all");
  const [targetIds,          setTargetIds]          = useState<string[]>([]);
  const [availableFrom,      setAvailableFrom]      = useState("");
  const [availableTo,        setAvailableTo]        = useState("");
  const [durationMinutes,    setDurationMinutes]    = useState(30);
  const [passThreshold,      setPassThreshold]      = useState(80);
  const [maxAttempts,        setMaxAttempts]        = useState(2);
  const [resultVisibility,   setResultVisibility]   = useState<"answers" | "score_only">("score_only");
  const [certificateEnabled, setCertificateEnabled] = useState(false);
  const [compositions,       setCompositions]       = useState<QuizCompositionRowInput[]>([]);

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "Гарчиг бөглөнө үү.";
    if (!availableFrom) errs.availableFrom = "Эхлэх хугацаа бөглөнө үү.";
    if (!availableTo) errs.availableTo = "Дуусах хугацаа бөглөнө үү.";
    if (availableFrom && availableTo && new Date(availableTo) <= new Date(availableFrom)) {
      errs.availableTo = "Дуусах хугацаа эхлэх хугацаанаас хойш байх ёстой.";
    }
    if (durationMinutes < 5) errs.durationMinutes = "Үргэлжлэх хугацаа хамгийн багадаа 5 минут байна.";
    if (compositions.length === 0) errs.compositions = "Хамгийн багадаа 1 найрлага оруулна уу.";
    if (audienceType !== "all" && targetIds.length === 0) errs.targetIds = "Зорилтот хүрээ сонгоно уу.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setServerError("");

    start(async () => {
      const res = await createQuiz({
        title:              title.trim(),
        description:        description.trim() || undefined,
        audienceType,
        targetIds,
        availableFrom,
        availableTo,
        durationMinutes,
        passThreshold,
        maxAttempts,
        resultVisibility,
        certificateEnabled,
        compositions,
      });

      if (!res.ok) {
        if (res.fieldErrors) {
          const mapped: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.fieldErrors)) mapped[k] = v;
          setErrors(mapped);
        }
        setServerError(res.error);
        return;
      }

      toast.success("Тест амжилттай үүслээ.");
      router.push("/quiz/manage");
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-3xl">
      {serverError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive">
          {serverError}
        </div>
      )}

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

      {/* 2. Хугацаа */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-5">
        <h2 className="text-sm font-semibold text-foreground">Хугацааны тохиргоо</h2>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">Эхлэх огноо <span className="text-destructive">*</span></label>
            <input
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

      {/* 3. Тохиргоо */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-5">
        <h2 className="text-sm font-semibold text-foreground">Тестийн тохиргоо</h2>

        <div className="grid grid-cols-2 gap-4">
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">Тэнцэх босго (%)</label>
            <input
              type="number"
              min={1}
              max={100}
              value={passThreshold}
              onChange={(e) => setPassThreshold(parseInt(e.target.value) || 80)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <div className="space-y-1.5">
            <label className="block text-sm font-medium text-foreground">Оролдлогын тоо</label>
            <input
              type="number"
              min={1}
              max={5}
              value={maxAttempts}
              onChange={(e) => setMaxAttempts(parseInt(e.target.value) || 2)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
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

      {/* 4. Хамрагдах хүрээ */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Хамрагдах хүрээ</h2>
        <QuizAudienceSelector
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

      {/* 5. Найрлага */}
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

      {/* Actions */}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {isPending ? "Хадгалж байна..." : "Ноорог хадгалах"}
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
