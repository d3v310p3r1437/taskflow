"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as Dialog from "@radix-ui/react-dialog";
import { Star, X, Loader2, CheckCircle2, ClipboardCheck } from "lucide-react";
import { evaluationFormSchema, type EvaluationFormValues } from "@/lib/validators/evaluations";
import { evaluateTask } from "@/server/actions/tasks";
import { FormField, inputClass } from "@/components/shared";
import type { TaskEvaluationRow } from "@/server/actions/tasks";
import type { Resolver } from "react-hook-form";

interface Props {
  taskId: string;
  awaitingEvaluation: boolean;
  evaluation: TaskEvaluationRow | null;
  canEvaluate: boolean;
  assigneeName: string | null;
}

export function TaskEvaluationSection({
  taskId,
  awaitingEvaluation,
  evaluation,
  canEvaluate,
  assigneeName,
}: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<EvaluationFormValues>({
    resolver: zodResolver(evaluationFormSchema) as Resolver<EvaluationFormValues>,
    defaultValues: {
      score:    evaluation ? parseFloat(evaluation.score) : 0,
      maxScore: evaluation ? parseFloat(evaluation.maxScore) : 10,
      comment:  evaluation?.comment ?? "",
    },
  });

  function openDialog() {
    form.reset({
      score:    evaluation ? parseFloat(evaluation.score) : 0,
      maxScore: evaluation ? parseFloat(evaluation.maxScore) : 10,
      comment:  evaluation?.comment ?? "",
    });
    setServerError(null);
    setOpen(true);
  }

  function onSubmit(values: EvaluationFormValues) {
    startTransition(async () => {
      setServerError(null);
      const fd = new FormData();
      fd.set("score",    String(values.score));
      fd.set("maxScore", String(values.maxScore));
      fd.set("comment",  values.comment ?? "");
      const result = await evaluateTask(taskId, fd);
      if (!result.ok) {
        setServerError(result.error);
        if (result.fieldErrors) {
          for (const [field, msg] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof EvaluationFormValues, { message: msg });
          }
        }
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  // Only render for meeting tasks (flag was ever set or evaluation exists)
  if (!awaitingEvaluation && !evaluation) return null;

  const canEdit = canEvaluate && evaluation?.status !== "final";

  return (
    <>
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-foreground">Үнэлгээ</h2>
        <div className="rounded-lg border border-border bg-card p-4 space-y-3">

          {/* Awaiting state — not yet evaluated */}
          {awaitingEvaluation && !evaluation && (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-yellow-100 dark:bg-yellow-900/30 px-3 py-1 text-xs font-medium text-yellow-700 dark:text-yellow-400">
                <Star className="h-3 w-3" />
                Үнэлгээ хүлээж байна
              </span>
              {canEvaluate && (
                <button
                  onClick={openDialog}
                  className="rounded-md bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors"
                >
                  Үнэлгээ өгөх
                </button>
              )}
            </div>
          )}

          {/* Evaluated result */}
          {evaluation && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-green-500" />
                  <span className="text-sm font-medium text-foreground">Үнэлэгдсэн</span>
                  {evaluation.status === "final" && (
                    <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
                      Дүгнэлт
                    </span>
                  )}
                </div>
                {canEdit && (
                  <button
                    onClick={openDialog}
                    className="rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground hover:bg-muted transition-colors"
                  >
                    Засах
                  </button>
                )}
              </div>

              <div className="flex items-baseline gap-2">
                <span className="text-2xl font-bold text-foreground">
                  {parseFloat(evaluation.score).toLocaleString("mn-MN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
                </span>
                <span className="text-sm text-muted-foreground">
                  / {parseFloat(evaluation.maxScore).toLocaleString("mn-MN", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} оноо
                </span>
                <span className="ml-auto rounded-full bg-primary/10 px-2.5 py-0.5 text-sm font-semibold text-primary">
                  {parseFloat(evaluation.scorePercentage).toFixed(1)}%
                </span>
              </div>

              {evaluation.comment && (
                <p className="text-sm text-foreground/80 border-t border-border pt-2">
                  {evaluation.comment}
                </p>
              )}

              <p className="text-xs text-muted-foreground">
                Үнэлэгч: {evaluation.evaluatorName ?? "—"}
              </p>
            </div>
          )}
        </div>
      </section>

      {/* Evaluation dialog */}
      <Dialog.Root open={open} onOpenChange={(v) => { if (!isPending) setOpen(v); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-40 bg-black/50 backdrop-blur-sm" />
          <Dialog.Content
            className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 shadow-xl"
            onInteractOutside={(e) => e.preventDefault()}
            onEscapeKeyDown={(e) => e.preventDefault()}
          >
            <div className="mb-5 flex items-start justify-between gap-3">
              <div>
                <Dialog.Title className="text-base font-semibold text-foreground flex items-center gap-2">
                  <ClipboardCheck className="h-4 w-4 text-primary" />
                  Үнэлгээ өгөх
                </Dialog.Title>
                {assigneeName && (
                  <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                    Гүйцэтгэгч: <span className="font-medium text-foreground">{assigneeName}</span>
                  </Dialog.Description>
                )}
              </div>
              <Dialog.Close
                onClick={() => setOpen(false)}
                disabled={isPending}
                className="rounded-md p-1 text-muted-foreground hover:text-foreground transition-colors disabled:opacity-50"
                aria-label="Хаах"
              >
                <X className="h-4 w-4" />
              </Dialog.Close>
            </div>

            <FormProvider {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                <div className="grid grid-cols-2 gap-3">
                  <FormField name="score" label="Авсан оноо" required>
                    <input
                      id="score"
                      type="number"
                      step="0.01"
                      min={0}
                      {...form.register("score")}
                      className={inputClass}
                    />
                  </FormField>
                  <FormField name="maxScore" label="Нийт оноо" required>
                    <input
                      id="maxScore"
                      type="number"
                      step="0.01"
                      min={0.01}
                      {...form.register("maxScore")}
                      className={inputClass}
                    />
                  </FormField>
                </div>

                <FormField name="comment" label="Тайлбар">
                  <textarea
                    id="comment"
                    rows={3}
                    placeholder="Үнэлгээний тайлбар оруулах (заавал биш)"
                    {...form.register("comment")}
                    className={inputClass}
                  />
                </FormField>

                {serverError && (
                  <p className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
                    {serverError}
                  </p>
                )}

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setOpen(false)}
                    disabled={isPending}
                    className="rounded-md border border-border bg-background px-4 py-2 text-sm text-foreground hover:bg-muted transition-colors disabled:opacity-50"
                  >
                    Болих
                  </button>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors disabled:opacity-50"
                  >
                    {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    Хадгалах
                  </button>
                </div>
              </form>
            </FormProvider>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}
