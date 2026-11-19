"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { EyeOff, AlertCircle, Send } from "lucide-react";
import { submitResponse } from "@/server/actions/survey-take";
import type { SurveyForResponse, SurveyResponseQuestion } from "@/server/actions/survey-take";
import type { SurveyAnswerInput } from "@/lib/validators/survey-response";

interface Props {
  survey: SurveyForResponse;
}

type AnswerState = {
  optionIds: string[];
  text: string;
  likert: number | null;
};

function initAnswer(q: SurveyResponseQuestion): AnswerState {
  return {
    optionIds: q.answerOptionIds,
    text:      q.answerText ?? "",
    likert:    q.answerLikert,
  };
}

export function SurveyRespondClient({ survey }: Props) {
  const router = useRouter();
  const [isPending, start] = useTransition();
  const [answers, setAnswers] = useState<Record<string, AnswerState>>(
    () => Object.fromEntries(survey.questions.map((q) => [q.id, initAnswer(q)])),
  );
  const [errors, setErrors] = useState<Record<string, boolean>>({});

  function update(qId: string, patch: Partial<AnswerState>) {
    setAnswers((prev) => ({ ...prev, [qId]: { ...prev[qId], ...patch } }));
    setErrors((prev) => ({ ...prev, [qId]: false }));
  }

  function isAnswered(q: SurveyResponseQuestion, a: AnswerState): boolean {
    if (q.type === "single" || q.type === "multiple") return a.optionIds.length > 0;
    if (q.type === "likert") return a.likert != null;
    return a.text.trim().length > 0;
  }

  function handleSubmit() {
    // Заавал асуултын client-side шалгалт (сервер дахин шалгана)
    const nextErrors: Record<string, boolean> = {};
    for (const q of survey.questions) {
      if (q.isRequired && !isAnswered(q, answers[q.id])) nextErrors[q.id] = true;
    }
    if (Object.keys(nextErrors).length > 0) {
      setErrors(nextErrors);
      toast.error("Заавал асуултуудыг бөглөнө үү.");
      return;
    }

    const payload: SurveyAnswerInput[] = survey.questions.map((q) => {
      const a = answers[q.id];
      return {
        questionId: q.id,
        optionIds:  q.type === "single" || q.type === "multiple" ? a.optionIds : [],
        text:       q.type === "text" ? a.text.trim() : "",
        likert:     q.type === "likert" && a.likert != null ? a.likert : undefined,
      };
    });

    start(async () => {
      const res = await submitResponse(survey.id, { answers: payload });
      if (!res.ok) { toast.error(res.error); return; }
      toast.success(survey.alreadyResponded ? "Хариулт шинэчлэгдлээ." : "Хариулт хадгалагдлаа.");
      router.push("/surveys");
      router.refresh();
    });
  }

  return (
    <div className="max-w-2xl space-y-6">
      {/* Header */}
      <div className="rounded-xl border border-border bg-card p-5 shadow-sm">
        <div className="flex items-center gap-2 mb-1">
          {survey.isAnonymous && (
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              <EyeOff className="h-2.5 w-2.5" />
              Нэр нууц
            </span>
          )}
          {survey.isMandatory && (
            <span className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400">
              <AlertCircle className="h-2.5 w-2.5" />
              Заавал
            </span>
          )}
        </div>
        <h1 className="text-lg font-semibold text-foreground">{survey.title}</h1>
        {survey.description && (
          <p className="text-sm text-muted-foreground mt-1">{survey.description}</p>
        )}
        {survey.isAnonymous && (
          <p className="text-xs text-muted-foreground mt-3 flex items-center gap-1.5">
            <EyeOff className="h-3.5 w-3.5" />
            Тайланд таны нэр гарахгүй (хариултууд нэгдсэн дүнгээр, 5-аас доош хариулттай бол харуулахгүй).
            Давхар бөглөлтөөс сэргийлэх зорилгоор хэн хариулсныг системд хадгална.
          </p>
        )}
      </div>

      {/* Questions */}
      {survey.questions.map((q, i) => (
        <QuestionCard
          key={q.id}
          index={i + 1}
          question={q}
          answer={answers[q.id]}
          error={errors[q.id]}
          onChange={(patch) => update(q.id, patch)}
        />
      ))}

      {/* Submit */}
      <div className="flex justify-end">
        <button
          onClick={handleSubmit}
          disabled={isPending}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-5 py-2.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
        >
          <Send className="h-4 w-4" />
          {isPending ? "Хадгалж байна..." : survey.alreadyResponded ? "Хариулт шинэчлэх" : "Илгээх"}
        </button>
      </div>
    </div>
  );
}

// ── Question card ──────────────────────────────────────────────

function QuestionCard({
  index, question: q, answer: a, error, onChange,
}: {
  index: number;
  question: SurveyResponseQuestion;
  answer: AnswerState;
  error?: boolean;
  onChange: (patch: Partial<AnswerState>) => void;
}) {
  return (
    <div className={`rounded-xl border bg-card p-5 shadow-sm ${error ? "border-destructive" : "border-border"}`}>
      <div className="mb-4">
        <p className="text-sm font-medium text-foreground">
          <span className="text-muted-foreground mr-1.5">{index}.</span>
          {q.text}
          {q.isRequired && <span className="text-destructive ml-1">*</span>}
        </p>
      </div>

      {q.type === "single" && (
        <div className="space-y-2">
          {q.options.map((o) => (
            <label key={o.id} className="flex items-center gap-2.5 cursor-pointer rounded-lg border border-border px-3 py-2 hover:bg-muted/40 transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5">
              <input
                type="radio"
                name={q.id}
                checked={a.optionIds[0] === o.id}
                onChange={() => onChange({ optionIds: [o.id] })}
                className="accent-[var(--primary)]"
              />
              <span className="text-sm text-foreground">{o.text}</span>
            </label>
          ))}
        </div>
      )}

      {q.type === "multiple" && (
        <div className="space-y-2">
          {q.options.map((o) => {
            const checked = a.optionIds.includes(o.id);
            return (
              <label key={o.id} className="flex items-center gap-2.5 cursor-pointer rounded-lg border border-border px-3 py-2 hover:bg-muted/40 transition-colors has-[:checked]:border-primary has-[:checked]:bg-primary/5">
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() =>
                    onChange({
                      optionIds: checked
                        ? a.optionIds.filter((id) => id !== o.id)
                        : [...a.optionIds, o.id],
                    })
                  }
                  className="accent-[var(--primary)]"
                />
                <span className="text-sm text-foreground">{o.text}</span>
              </label>
            );
          })}
        </div>
      )}

      {q.type === "likert" && q.likertPoints && (
        <div>
          <div className="flex flex-wrap gap-2">
            {Array.from({ length: q.likertPoints }, (_, i) => i + 1).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => onChange({ likert: v })}
                className={`h-10 w-10 rounded-lg border text-sm font-medium transition-colors ${
                  a.likert === v
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-foreground hover:bg-muted/40"
                }`}
              >
                {v}
              </button>
            ))}
          </div>
          {(q.likertMinLabel || q.likertMaxLabel) && (
            <div className="flex justify-between text-xs text-muted-foreground mt-2">
              <span>{q.likertMinLabel}</span>
              <span>{q.likertMaxLabel}</span>
            </div>
          )}
        </div>
      )}

      {q.type === "text" && (
        <textarea
          value={a.text}
          onChange={(e) => onChange({ text: e.target.value })}
          rows={3}
          maxLength={5000}
          placeholder="Хариултаа бичнэ үү..."
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/40"
        />
      )}

      {error && (
        <p className="text-xs text-destructive mt-2 flex items-center gap-1">
          <AlertCircle className="h-3 w-3" />
          Энэ асуултад заавал хариулна уу.
        </p>
      )}
    </div>
  );
}
