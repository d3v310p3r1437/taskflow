"use client";

import { useState, useTransition, useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { toast } from "sonner";
import { X, Loader2 } from "lucide-react";
import { WORDSEARCH_LANGUAGE, WORDSEARCH_LANGUAGE_LABELS, type WordSearchLanguage } from "@/db/schema/wordsearch";
import {
  createWord,
  updateWord,
  type WordListItem,
} from "@/server/actions/wordsearch-words";

interface Props {
  open:         boolean;
  onOpenChange: (v: boolean) => void;
  onSaved?:     () => void; // зөвхөн АМЖИЛТТАЙ хадгалсны дараа дуудагдана — Цуцлах/X дээр биш
  categories:   string[];
  initial?:     WordListItem;
}

export function WordFormDialog({ open, onOpenChange, onSaved, categories, initial }: Props) {
  const [isPending, startTransition] = useTransition();

  const [category, setCategory] = useState("");
  const [language,  setLanguage]  = useState<WordSearchLanguage>("mn");
  const [word,      setWord]      = useState("");
  const [errors,    setErrors]    = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    if (initial) {
      setCategory(initial.category);
      setLanguage(initial.language);
      setWord(initial.word);
    } else {
      setCategory("");
      setLanguage("mn");
      setWord("");
    }
    setErrors({});
  }, [open, initial]);

  function validate(): boolean {
    const errs: Record<string, string> = {};
    if (!category.trim()) errs.category = "Ангилал оруулна уу.";
    if (!word.trim())     errs.word     = "Үг оруулна уу.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function handleSubmit() {
    if (!validate()) return;
    startTransition(async () => {
      const payload = {
        category: category.trim(),
        language,
        word:     word.trim(),
      };

      const res = initial
        ? await updateWord(initial.id, payload)
        : await createWord(payload);

      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        toast.error(res.error);
        return;
      }

      toast.success(initial ? "Үг засагдлаа." : "Үг нэмэгдлээ.");
      onOpenChange(false);
      onSaved?.();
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
            {initial ? "Үг засах" : "Шинэ үг"}
          </Dialog.Title>
          <Dialog.Description className="text-sm text-muted-foreground mb-5">
            Хэлээс хамааран үг зөвхөн кирилл (Монгол) эсвэл латин (Англи) үсгээс бүрдэнэ.
          </Dialog.Description>

          <div className="space-y-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">Ангилал</label>
              <input
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                list="wordsearch-category-options"
                placeholder="ж: Нийслэл"
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              <datalist id="wordsearch-category-options">
                {categories.map((c) => <option key={c} value={c} />)}
              </datalist>
              {errors.category && <p className="mt-1 text-xs text-danger-emphasis">{errors.category}</p>}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">Хэл</label>
              <select
                value={language}
                onChange={(e) => setLanguage(e.target.value as WordSearchLanguage)}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              >
                {WORDSEARCH_LANGUAGE.map((l) => (
                  <option key={l} value={l}>{WORDSEARCH_LANGUAGE_LABELS[l]}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-foreground">Үг</label>
              <input
                value={word}
                onChange={(e) => setWord(e.target.value)}
                placeholder={language === "mn" ? "ж: Улаанбаатар" : "e.g. London"}
                className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
              {errors.word && <p className="mt-1 text-xs text-danger-emphasis">{errors.word}</p>}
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
