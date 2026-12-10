"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { EyeOff, AlertCircle } from "lucide-react";
import { SurveyAudienceSelector } from "./SurveyAudienceSelector";
import { QuestionBuilder, emptyQuestion, type DraftQuestion } from "./QuestionBuilder";
import { createSurvey, updateSurvey } from "@/server/actions/survey";
import type { SurveyEditData, SurveyTargetOption } from "@/server/actions/survey";
import type { SurveyAudienceType, SurveyTargetType } from "@/db/schema/survey";
import { FieldShell } from "@/components/shared/form/FormField";

interface Props {
  units:     SurveyTargetOption[];
  positions: SurveyTargetOption[];
  users:     SurveyTargetOption[];
  initial?:  SurveyEditData;
}

// audienceType → survey_targets.target_type
const AUDIENCE_TO_TARGET: Record<Exclude<SurveyAudienceType, "all">, SurveyTargetType> = {
  units:     "unit",
  positions: "position",
  users:     "user",
};

function initialQuestions(initial?: SurveyEditData): DraftQuestion[] {
  if (!initial || initial.questions.length === 0) return [emptyQuestion("single")];
  return initial.questions.map((q) => ({
    text:           q.text,
    type:           q.type,
    isRequired:     q.isRequired,
    options:        q.options.length > 0 ? q.options.map((o) => o.text) : ["", ""],
    likertPoints:   q.likertPoints ?? 5,
    likertMinLabel: q.likertMinLabel,
    likertMaxLabel: q.likertMaxLabel,
  }));
}

export function SurveyForm({ units, positions, users, initial }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const isEdit = !!initial;

  const [title,        setTitle]        = useState(initial?.title ?? "");
  const [description,  setDescription]  = useState(initial?.description ?? "");
  const [audienceType, setAudienceType] = useState<SurveyAudienceType>(initial?.audienceType ?? "all");
  const [targetIds,    setTargetIds]    = useState<string[]>(initial?.targets.map((t) => t.id) ?? []);
  const [isAnonymous,  setIsAnonymous]  = useState(initial?.isAnonymous ?? false);
  const [isMandatory,  setIsMandatory]  = useState(initial?.isMandatory ?? false);
  const [opensAt,      setOpensAt]      = useState(initial?.opensAt ?? "");
  const [closesAt,     setClosesAt]     = useState(initial?.closesAt ?? "");
  const [questions,    setQuestions]    = useState<DraftQuestion[]>(initialQuestions(initial));

  const [errors,      setErrors]      = useState<Record<string, string>>({});
  const [serverError, setServerError] = useState("");

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!title.trim()) errs.title = "Гарчиг бөглөнө үү.";
    if (audienceType !== "all" && targetIds.length === 0) errs.targets = "Зорилтот хүрээ сонгоно уу.";
    if (opensAt && closesAt && new Date(closesAt) <= new Date(opensAt)) {
      errs.closesAt = "Хаах хугацаа нээх хугацаанаас хойш байх ёстой.";
    }
    if (questions.length === 0) errs.questions = "Хамгийн багадаа 1 асуулт оруулна уу.";

    questions.forEach((q, i) => {
      if (!q.text.trim()) errs[`q${i}.text`] = "Асуултын текст бөглөнө үү.";
      if (q.type === "single" || q.type === "multiple") {
        const filled = q.options.filter((o) => o.trim());
        if (filled.length < 2) errs[`q${i}.options`] = "Хамгийн багадаа 2 сонголт оруулна уу.";
      }
      if (q.type === "likert") {
        if (!q.likertMinLabel.trim()) errs[`q${i}.likertMinLabel`] = "Шошго бөглөнө үү.";
        if (!q.likertMaxLabel.trim()) errs[`q${i}.likertMaxLabel`] = "Шошго бөглөнө үү.";
      }
    });

    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!validate()) return;
    setServerError("");

    const targets =
      audienceType === "all"
        ? []
        : targetIds.map((id) => ({ type: AUDIENCE_TO_TARGET[audienceType], id }));

    const payload = {
      title:        title.trim(),
      description:  description.trim() || undefined,
      audienceType,
      targets,
      isAnonymous,
      isMandatory,
      opensAt:      opensAt || undefined,
      closesAt:     closesAt || undefined,
      questions:    questions.map((q) => ({
        text:           q.text.trim(),
        type:           q.type,
        isRequired:     q.isRequired,
        options:
          q.type === "single" || q.type === "multiple"
            ? q.options.filter((o) => o.trim()).map((o) => ({ text: o.trim() }))
            : [],
        likertPoints:   q.type === "likert" ? q.likertPoints : undefined,
        likertMinLabel: q.type === "likert" ? q.likertMinLabel.trim() : undefined,
        likertMaxLabel: q.type === "likert" ? q.likertMaxLabel.trim() : undefined,
      })),
    };

    start(async () => {
      const res = isEdit ? await updateSurvey(initial!.id, payload) : await createSurvey(payload);
      if (!res.ok) {
        // 9.5: server Zod issues inline — "questions.2.text" → the form's "q2.text" key
        if (res.fieldErrors) {
          const mapped: Record<string, string> = {};
          for (const [k, v] of Object.entries(res.fieldErrors)) {
            const key = k
              .replace(/^questions\.(\d+)\.options\..*/, "q$1.options")
              .replace(/^questions\.(\d+)\./, "q$1.")
              .replace(/^targets\..*/, "targets");
            mapped[key] ??= v;
          }
          setErrors(mapped);
        }
        setServerError(res.error);
        toast.error(res.error);
        return;
      }
      toast.success(isEdit ? "Судалгаа шинэчлэгдлээ." : "Судалгаа амжилттай үүслээ.");
      router.push("/surveys?tab=manage");
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-8 max-w-3xl">
      {serverError && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-danger-emphasis">
          {serverError}
        </div>
      )}

      {/* 1. Үндсэн мэдээлэл */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-5">
        <h2 className="text-sm font-semibold text-foreground">Үндсэн мэдээлэл</h2>

        <FieldShell id="title" label="Гарчиг" required error={errors.title}>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Судалгааны нэр..."
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </FieldShell>

        <FieldShell id="description" label="Тайлбар">
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Судалгааны тайлбар (заавал биш)..."
            rows={3}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </FieldShell>
      </section>

      {/* 2. Тохиргоо */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-5">
        <h2 className="text-sm font-semibold text-foreground">Тохиргоо</h2>

        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isAnonymous}
            onChange={(e) => setIsAnonymous(e.target.checked)}
            className="accent-primary h-4 w-4 mt-0.5"
          />
          <div>
            <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
              <EyeOff className="h-3.5 w-3.5" /> Нэр нууцлах
            </p>
            <p className="text-xs text-muted-foreground">Тайланд хэн юу хариулсныг харуулахгүй, 5-аас цөөн хариулттай бол үр дүнг нууна. Хэн хариулсныг системд хадгална (давхар бөглөлтөөс сэргийлэх).</p>
          </div>
        </label>

        <label className="flex items-start gap-3 cursor-pointer">
          <input
            type="checkbox"
            checked={isMandatory}
            onChange={(e) => setIsMandatory(e.target.checked)}
            className="accent-primary h-4 w-4 mt-0.5"
          />
          <div>
            <p className="text-sm font-medium text-foreground flex items-center gap-1.5">
              <AlertCircle className="h-3.5 w-3.5" /> Заавал бөглөх
            </p>
            <p className="text-xs text-muted-foreground">Ажилтанд заавал гэж сануулна (системийг хаахгүй).</p>
          </div>
        </label>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <FieldShell id="opensAt" label="Нээх хугацаа">
            <input
              type="datetime-local"
              value={opensAt}
              onChange={(e) => setOpensAt(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </FieldShell>
          <FieldShell id="closesAt" label="Хаах хугацаа" error={errors.closesAt}>
            <input
              type="datetime-local"
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </FieldShell>
        </div>
        <p className="text-xs text-muted-foreground">Хоосон орхивол хугацаагүй (үргэлж нээлттэй) судалгаа болно.</p>
      </section>

      {/* 3. Хамрагдах хүрээ */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-4">
        <h2 className="text-sm font-semibold text-foreground">Хамрагдах хүрээ</h2>
        <SurveyAudienceSelector
          audienceType={audienceType}
          targetIds={targetIds}
          units={units}
          positions={positions}
          users={users}
          onAudienceChange={setAudienceType}
          onTargetIdsChange={setTargetIds}
          error={errors.targets}
        />
      </section>

      {/* 4. Асуултууд */}
      <section className="rounded-xl border border-border bg-card p-6 space-y-4">
        <div>
          <h2 className="text-sm font-semibold text-foreground">Асуултууд</h2>
          <p className="text-xs text-muted-foreground mt-1">
            Төрөл сонгож асуулт нэмнэ. Судалгаа нь зөв хариултгүй — санал цуглуулна.
          </p>
        </div>
        <QuestionBuilder
          value={questions}
          onChange={setQuestions}
          errors={errors}
          generalError={errors.questions}
        />
      </section>

      {/* Actions */}
      <div className="flex gap-3">
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-6 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
        >
          {isPending ? "Хадгалж байна..." : isEdit ? "Хадгалах" : "Ноорог хадгалах"}
        </button>
        <a
          href="/surveys?tab=manage"
          className="inline-flex items-center rounded-lg border border-border px-6 py-2.5 text-sm font-medium text-foreground hover:bg-muted transition-colors"
        >
          Цуцлах
        </a>
      </div>
    </form>
  );
}
