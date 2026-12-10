"use client";

import { useState, useTransition, useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { X, Plus, Trash2, Loader2 } from "lucide-react";
import {
  createQuestion,
  updateQuestion,
  type CategoryListItem,
  type QuestionDetail,
} from "@/server/actions/quiz-questions";
import { QUIZ_DIFFICULTY, QUIZ_DIFFICULTY_LABELS } from "@/db/schema/quiz";
import { QuizImageUpload } from "./QuizImageUpload";

interface AnswerRow {
  id?:       string; // QUIZ-005: existing answer id — kept on edit
  text:      string;
  imageUrl:  string;
  isCorrect: boolean;
}

const emptyAnswer = (): AnswerRow => ({ text: "", imageUrl: "", isCorrect: false });

interface Props {
  open:        boolean;
  onOpenChange:(v: boolean) => void;
  categories:  CategoryListItem[];
  initial?:    QuestionDetail;
}

export function QuestionFormDialog({ open, onOpenChange, categories, initial }: Props) {
  const [isPending, startTransition] = useTransition();

  const [categoryId,   setCategoryId]   = useState("");
  const [text,         setText]         = useState("");
  const [imageUrl,     setImageUrl]     = useState("");
  const [difficulty,   setDifficulty]   = useState<"easy" | "medium" | "hard">("easy");
  const [explanation,  setExplanation]  = useState("");
  const [answers,      setAnswers]      = useState<AnswerRow[]>([emptyAnswer(), emptyAnswer()]);
  const [errors,       setErrors]       = useState<Record<string, string>>({});

  // Populate form when editing
  useEffect(() => {
    if (!open) return;
    if (initial) {
      setCategoryId(initial.categoryId);
      setText(initial.text);
      setImageUrl(initial.imageUrl ?? "");
      setDifficulty(initial.difficulty as "easy" | "medium" | "hard");
      setExplanation(initial.explanation ?? "");
      setAnswers(initial.answers.map((a) => ({
        id:        a.id,
        text:      a.text,
        imageUrl:  a.imageUrl ?? "",
        isCorrect: a.isCorrect,
      })));
    } else {
      setCategoryId(categories[0]?.id ?? "");
      setText("");
      setImageUrl("");
      setDifficulty("easy");
      setExplanation("");
      setAnswers([emptyAnswer(), emptyAnswer()]);
    }
    setErrors({});
  }, [open, initial, categories]);

  function setAnswerField(idx: number, field: keyof AnswerRow, value: string | boolean) {
    setAnswers((prev) => prev.map((a, i) => i === idx ? { ...a, [field]: value } : a));
  }

  function setCorrect(idx: number) {
    setAnswers((prev) => prev.map((a, i) => ({ ...a, isCorrect: i === idx })));
  }

  function addAnswer() {
    if (answers.length >= 6) return;
    setAnswers((prev) => [...prev, emptyAnswer()]);
  }

  function removeAnswer(idx: number) {
    if (answers.length <= 2) return;
    setAnswers((prev) => prev.filter((_, i) => i !== idx));
  }

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!categoryId)     errs.categoryId  = "Ангилал сонгоно уу.";
    if (!text.trim())    errs.text        = "Асуултын текст оруулна уу.";
    if (answers.length < 2 || answers.length > 6) errs.answers = "Хариултын тоо 2–6 байх ёстой.";
    for (let i = 0; i < answers.length; i++) {
      if (!answers[i].text.trim()) errs[`answer_${i}`] = "Хариултын текст оруулна уу.";
    }
    const correctCount = answers.filter((a) => a.isCorrect).length;
    if (correctCount !== 1) errs.answers = "Яг нэг зөв хариулт сонгоно уу.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;
    startTransition(async () => {
      const payload = {
        categoryId,
        text: text.trim(),
        imageUrl: imageUrl || undefined,
        difficulty,
        explanation: explanation.trim() || undefined,
        answers: answers.map((a) => ({
          id:        a.id,
          text:      a.text.trim(),
          imageUrl:  a.imageUrl || undefined,
          isCorrect: a.isCorrect,
        })),
      };

      const res = initial
        ? await updateQuestion(initial.id, payload)
        : await createQuestion(payload);

      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        toast.error(res.error);
        return;
      }
      toast.success(initial ? "Асуулт шинэчлэгдлээ." : "Асуулт нэмэгдлээ.");
      onOpenChange(false);
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !isPending && onOpenChange(v)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-2xl -translate-x-1/2 -translate-y-1/2 max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>

          <Dialog.Title className="text-base font-semibold text-foreground mb-5">
            {initial ? "Асуулт засах" : "Шинэ асуулт"}
          </Dialog.Title>
          <Dialog.Description className="sr-only">
            {initial ? "Асуултын мэдээллийг засах маягт" : "Шинэ асуулт болон хариултуудыг бүртгэх маягт"}
          </Dialog.Description>

          <div className="space-y-5">
            {/* Category + Difficulty row */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Ангилал <span className="text-danger-emphasis">*</span></label>
                <select
                  value={categoryId}
                  onChange={(e) => setCategoryId(e.target.value)}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  <option value="">— Сонгох —</option>
                  {categories.filter((c) => c.isActive).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                {errors.categoryId && <p className="text-xs text-danger-emphasis">{errors.categoryId}</p>}
              </div>

              <div className="space-y-1.5">
                <label className="text-sm font-medium text-foreground">Хүндрэл <span className="text-danger-emphasis">*</span></label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value as "easy" | "medium" | "hard")}
                  className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                >
                  {QUIZ_DIFFICULTY.map((d) => (
                    <option key={d} value={d}>{QUIZ_DIFFICULTY_LABELS[d]}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Question text */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Асуулт <span className="text-danger-emphasis">*</span></label>
              <textarea
                value={text}
                onChange={(e) => setText(e.target.value)}
                rows={3}
                placeholder="Асуултын текст"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
              />
              {errors.text && <p className="text-xs text-danger-emphasis">{errors.text}</p>}
            </div>

            {/* Question image */}
            <QuizImageUpload value={imageUrl} onChange={setImageUrl} label="Асуултын зураг (сонголтоор)" />

            {/* Answers */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium text-foreground">
                  Хариулт <span className="text-danger-emphasis">*</span>
                  <span className="ml-1.5 text-xs font-normal text-muted-foreground">(2–6, ЗӨВ-ийг radio-гоор сонгох)</span>
                </label>
                {answers.length < 6 && (
                  <button
                    type="button"
                    onClick={addAnswer}
                    className="inline-flex items-center gap-1 text-xs text-primary hover:text-primary/80"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Нэмэх
                  </button>
                )}
              </div>

              {errors.answers && <p className="text-xs text-danger-emphasis">{errors.answers}</p>}

              <div className="space-y-2">
                {answers.map((a, idx) => (
                  <div key={idx} className={`rounded-lg border p-3 space-y-2 ${a.isCorrect ? "border-success bg-success-subtle" : "border-border"}`}>
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="correctAnswer"
                        checked={a.isCorrect}
                        onChange={() => setCorrect(idx)}
                        className="h-4 w-4 accent-success cursor-pointer"
                        title="Зөв хариулт"
                      />
                      <input
                        value={a.text}
                        onChange={(e) => setAnswerField(idx, "text", e.target.value)}
                        placeholder={`${idx + 1}. хариулт`}
                        className="flex-1 rounded-md border border-input bg-background px-2.5 py-1.5 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                      />
                      {answers.length > 2 && (
                        <button
                          type="button"
                          onClick={() => removeAnswer(idx)}
                          className="text-muted-foreground hover:text-danger-emphasis transition-colors"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                    {errors[`answer_${idx}`] && <p className="text-xs text-danger-emphasis ml-6">{errors[`answer_${idx}`]}</p>}
                    <div className="ml-6">
                      <QuizImageUpload
                        value={a.imageUrl}
                        onChange={(url) => setAnswerField(idx, "imageUrl", url)}
                        label="Хариултын зураг (сонголтоор)"
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Explanation */}
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-foreground">Тайлбар <span className="text-muted-foreground text-xs font-normal">(сонголтоор — зөв хариултын тайлбар)</span></label>
              <textarea
                value={explanation}
                onChange={(e) => setExplanation(e.target.value)}
                rows={2}
                placeholder="Үе 2-т үр дүнд харуулна"
                className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 resize-none"
              />
            </div>
          </div>

          <div className="mt-6 flex justify-end gap-3">
            <Dialog.Close asChild>
              <button
                disabled={isPending}
                className="rounded-lg border border-border bg-background px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Цуцлах
              </button>
            </Dialog.Close>
            <button
              onClick={handleSubmit}
              disabled={isPending}
              className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {initial ? "Хадгалах" : "Нэмэх"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
