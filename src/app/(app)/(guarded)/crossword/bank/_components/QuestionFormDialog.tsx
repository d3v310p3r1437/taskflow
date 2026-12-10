"use client";

import { useState, useTransition, useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { X, Loader2 } from "lucide-react";
import {
  createCrosswordQuestion,
  updateCrosswordQuestion,
  type CategoryOption,
  type QuestionListItem,
} from "@/server/actions/crossword-questions";

interface Props {
  open:         boolean;
  onOpenChange: (v: boolean) => void;
  categories:   CategoryOption[];
  initial?:     QuestionListItem;
}

export function QuestionFormDialog({ open, onOpenChange, categories, initial }: Props) {
  const [isPending, startTransition] = useTransition();

  const [categoryId,  setCategoryId]  = useState("");
  const [question,    setQuestion]    = useState("");
  const [answer,      setAnswer]      = useState("");
  const [errors,      setErrors]      = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setCategoryId(initial.categoryId ?? "");
      setQuestion(initial.question);
      setAnswer(initial.answer);
    } else {
      setCategoryId("");
      setQuestion("");
      setAnswer("");
    }
    setErrors({});
  }, [open, initial]);

  // `categories` нь зөвхөн идэвхтэй ангилал агуулна — засварлаж буй асуулт идэвхгүй
  // болсон ангилалтай бол select-д харагдахгүй тул "Ангилалгүй" мэт төөрөгдүүлнэ.
  // Тухайн ангиллыг сонголтод нэмж харуулна (сонгохоос өөрөөр өөрчлөгдөхгүй).
  const categoryOptions =
    initial?.categoryId && !categories.some((c) => c.id === initial.categoryId)
      ? [...categories, { id: initial.categoryId, name: `${initial.categoryName ?? "?"} (идэвхгүй)` }]
      : categories;

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!question.trim()) errs.question = "Асуултын текст оруулна уу.";
    if (!answer.trim())   errs.answer   = "Хариулт оруулна уу.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;
    startTransition(async () => {
      const payload = {
        categoryId: categoryId || undefined,
        question:   question.trim(),
        answer:     answer.trim(),
      };

      const res = initial
        ? await updateCrosswordQuestion(initial.id, payload)
        : await createCrosswordQuestion(payload);

      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        toast.error(res.error);
        return;
      }

      toast.success(initial ? "Асуулт засагдлаа." : "Асуулт нэмэгдлээ.");
      onOpenChange(false);
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={(v) => !isPending && onOpenChange(v)}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-lg -translate-x-1/2 -translate-y-1/2 max-h-[90vh] overflow-y-auto rounded-2xl border border-border bg-card p-6 shadow-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>

          <Dialog.Title className="text-base font-semibold text-foreground mb-1">
            {initial ? "Асуулт засах" : "Шинэ асуулт"}
          </Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground mb-5">
            Хариулт зөвхөн кирилл үсгээс бүрдэнэ (тоо, тэмдэгт зөвшөөрөгдөхгүй).
          </Dialog.Description>

          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">Ангилал</label>
              <select
                value={categoryId}
                onChange={(e) => setCategoryId(e.target.value)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                <option value="">Ангилалгүй</option>
                {categoryOptions.map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">Асуулт (clue)</label>
              <textarea
                value={question}
                onChange={(e) => setQuestion(e.target.value)}
                rows={3}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {errors.question && <p className="mt-1 text-xs text-danger-emphasis">{errors.question}</p>}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">Хариулт</label>
              <input
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                placeholder="ж: Улаанбаатар хот"
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {errors.answer && <p className="mt-1 text-xs text-danger-emphasis">{errors.answer}</p>}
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
