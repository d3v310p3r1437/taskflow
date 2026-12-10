"use client";

import { Plus, X, ChevronUp, ChevronDown, GripVertical } from "lucide-react";
import {
  SURVEY_QUESTION_TYPE, SURVEY_QUESTION_TYPE_LABELS,
  type SurveyQuestionType,
} from "@/db/schema/survey";

export interface DraftQuestion {
  text:           string;
  type:           SurveyQuestionType;
  isRequired:     boolean;
  options:        string[];   // single/multiple
  likertPoints:   number;     // likert
  likertMinLabel: string;
  likertMaxLabel: string;
}

export function emptyQuestion(type: SurveyQuestionType = "single"): DraftQuestion {
  return {
    text:           "",
    type,
    isRequired:     false,
    options:        type === "single" || type === "multiple" ? ["", ""] : [],
    likertPoints:   5,
    likertMinLabel: "",
    likertMaxLabel: "",
  };
}

interface Props {
  value:    DraftQuestion[];
  onChange: (qs: DraftQuestion[]) => void;
  errors?:  Record<string, string>;   // keyed by `q${idx}` and `q${idx}.options` etc.
  generalError?: string;
}

export function QuestionBuilder({ value, onChange, errors = {}, generalError }: Props) {
  function update(idx: number, patch: Partial<DraftQuestion>) {
    onChange(value.map((q, i) => (i === idx ? { ...q, ...patch } : q)));
  }

  function changeType(idx: number, type: SurveyQuestionType) {
    const q = value[idx];
    const needsOptions = type === "single" || type === "multiple";
    update(idx, {
      type,
      options: needsOptions ? (q.options.length >= 2 ? q.options : ["", ""]) : [],
    });
  }

  function addQuestion() {
    onChange([...value, emptyQuestion("single")]);
  }

  function removeQuestion(idx: number) {
    onChange(value.filter((_, i) => i !== idx));
  }

  function move(idx: number, dir: -1 | 1) {
    const j = idx + dir;
    if (j < 0 || j >= value.length) return;
    const next = [...value];
    [next[idx], next[j]] = [next[j], next[idx]];
    onChange(next);
  }

  // ── option helpers ──
  function addOption(qi: number) {
    update(qi, { options: [...value[qi].options, ""] });
  }
  function setOption(qi: number, oi: number, text: string) {
    update(qi, { options: value[qi].options.map((o, i) => (i === oi ? text : o)) });
  }
  function removeOption(qi: number, oi: number) {
    update(qi, { options: value[qi].options.filter((_, i) => i !== oi) });
  }

  return (
    <div className="space-y-4">
      {generalError && <p className="text-xs text-danger-emphasis">{generalError}</p>}

      {value.length === 0 && (
        <div className="rounded-xl border-2 border-dashed border-border p-8 text-center">
          <p className="text-sm text-muted-foreground">Асуулт нэмээгүй байна.</p>
        </div>
      )}

      {value.map((q, qi) => (
        <div key={qi} className="rounded-xl border border-border bg-muted/20 p-4 space-y-4">
          {/* Header: index + move + remove */}
          <div className="flex items-center gap-2">
            <GripVertical className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs font-semibold text-muted-foreground">Асуулт {qi + 1}</span>
            <div className="ml-auto flex items-center gap-1">
              <button
                aria-label="Асуултыг дээш зөөх"
                type="button" onClick={() => move(qi, -1)} disabled={qi === 0}
                className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
              >
                <ChevronUp className="h-4 w-4" />
              </button>
              <button
                aria-label="Асуултыг доош зөөх"
                type="button" onClick={() => move(qi, 1)} disabled={qi === value.length - 1}
                className="rounded p-1 text-muted-foreground hover:text-foreground disabled:opacity-30"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
              <button
                type="button" onClick={() => removeQuestion(qi)}
                className="rounded p-1 text-muted-foreground hover:text-danger-emphasis"
                title="Асуулт устгах"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Type picker */}
          <div className="flex flex-wrap gap-2">
            {SURVEY_QUESTION_TYPE.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => changeType(qi, t)}
                className={[
                  "rounded-lg border px-3 py-1 text-xs font-medium transition-colors",
                  q.type === t
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground",
                ].join(" ")}
              >
                {SURVEY_QUESTION_TYPE_LABELS[t]}
              </button>
            ))}
          </div>

          {/* Question text */}
          <div className="space-y-1.5">
            <input
              value={q.text}
              onChange={(e) => update(qi, { text: e.target.value })}
              placeholder="Асуултын текст..."
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
            {errors[`q${qi}.text`] && <p className="text-xs text-danger-emphasis">{errors[`q${qi}.text`]}</p>}
          </div>

          {/* Type-specific config */}
          {(q.type === "single" || q.type === "multiple") && (
            <div className="space-y-2">
              <p className="text-xs font-medium text-muted-foreground">Сонголтууд</p>
              {q.options.map((o, oi) => (
                <div key={oi} className="flex items-center gap-2">
                  <span className="text-xs text-muted-foreground w-4 text-center">{oi + 1}.</span>
                  <input
                    value={o}
                    onChange={(e) => setOption(qi, oi, e.target.value)}
                    placeholder={`Сонголт ${oi + 1}`}
                    className="flex-1 rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  <button
                    type="button"
                    onClick={() => removeOption(qi, oi)}
                    disabled={q.options.length <= 2}
                    className="rounded p-1 text-muted-foreground hover:text-danger-emphasis disabled:opacity-30"
                    title="Сонголт хасах"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() => addOption(qi)}
                className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline"
              >
                <Plus className="h-3.5 w-3.5" />
                Сонголт нэмэх
              </button>
              {errors[`q${qi}.options`] && <p className="text-xs text-danger-emphasis">{errors[`q${qi}.options`]}</p>}
            </div>
          )}

          {q.type === "likert" && (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-muted-foreground">Шатны цэг</label>
                  <select
                    value={q.likertPoints}
                    onChange={(e) => update(qi, { likertPoints: Number(e.target.value) })}
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  >
                    {[2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n}>{n} шат</option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-muted-foreground">Хамгийн бага шошго</label>
                  <input
                    value={q.likertMinLabel}
                    onChange={(e) => update(qi, { likertMinLabel: e.target.value })}
                    placeholder="Огт үгүй"
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  {errors[`q${qi}.likertMinLabel`] && <p className="text-xs text-danger-emphasis">{errors[`q${qi}.likertMinLabel`]}</p>}
                </div>
                <div className="space-y-1.5">
                  <label className="block text-xs font-medium text-muted-foreground">Хамгийн их шошго</label>
                  <input
                    value={q.likertMaxLabel}
                    onChange={(e) => update(qi, { likertMaxLabel: e.target.value })}
                    placeholder="Маш их санал нийлнэ"
                    className="w-full rounded-md border border-input bg-background px-3 py-1.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                  />
                  {errors[`q${qi}.likertMaxLabel`] && <p className="text-xs text-danger-emphasis">{errors[`q${qi}.likertMaxLabel`]}</p>}
                </div>
              </div>
              {/* preview */}
              <div className="flex flex-wrap items-center gap-2 rounded-lg bg-background border border-border px-3 py-2">
                <span className="text-xs text-muted-foreground">{q.likertMinLabel || "Бага"}</span>
                {Array.from({ length: q.likertPoints }).map((_, i) => (
                  <span key={i} className="flex h-6 w-6 items-center justify-center rounded-full border border-border text-xs text-muted-foreground">
                    {i + 1}
                  </span>
                ))}
                <span className="text-xs text-muted-foreground">{q.likertMaxLabel || "Их"}</span>
              </div>
            </div>
          )}

          {q.type === "text" && (
            <div className="rounded-lg border border-dashed border-border px-3 py-2">
              <p className="text-xs text-muted-foreground">Ажилтан чөлөөт текстээр хариулна (сонголтгүй).</p>
            </div>
          )}

          {/* Required switch */}
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={q.isRequired}
              onChange={(e) => update(qi, { isRequired: e.target.checked })}
              className="accent-primary h-4 w-4"
            />
            <span className="text-xs text-foreground">Заавал хариулах</span>
          </label>
        </div>
      ))}

      <button
        type="button"
        onClick={addQuestion}
        className="inline-flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-2 text-sm font-medium text-muted-foreground hover:border-primary/50 hover:text-foreground transition-colors"
      >
        <Plus className="h-4 w-4" />
        Асуулт нэмэх
      </button>
    </div>
  );
}
