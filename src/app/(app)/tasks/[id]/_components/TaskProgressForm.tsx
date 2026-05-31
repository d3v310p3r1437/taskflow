"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { addTaskProgressSchema, type AddTaskProgressInput } from "@/lib/validators/tasks";
import { addTaskProgress } from "@/server/actions/tasks";

interface TaskProgressFormProps {
  taskId: string;
  currentPercent: number;
}

export function TaskProgressForm({ taskId, currentPercent }: TaskProgressFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const form = useForm<AddTaskProgressInput>({
    resolver: zodResolver(addTaskProgressSchema) as Resolver<AddTaskProgressInput>,
    defaultValues: {
      taskId,
      progressPercent: currentPercent,
      note: "",
    },
  });

  function onSubmit(values: AddTaskProgressInput) {
    setServerError(null);
    setSuccess(false);
    const fd = new FormData();
    fd.append("taskId",          values.taskId);
    fd.append("progressPercent", String(values.progressPercent));
    if (values.note) fd.append("note", values.note);

    startTransition(async () => {
      const result = await addTaskProgress(fd);
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof AddTaskProgressInput, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      setSuccess(true);
      form.reset({ taskId, progressPercent: values.progressPercent, note: "" });
      router.refresh();
    });
  }

  const watched = form.watch("progressPercent");

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
        <input type="hidden" {...form.register("taskId")} />

        {/* Явц слайдер */}
        <FormField name="progressPercent" label="Явцын хувь" required>
          <div className="space-y-2">
            <div className="flex items-center gap-3">
              <input
                type="range"
                min={0}
                max={100}
                step={5}
                {...form.register("progressPercent")}
                className="flex-1 accent-primary"
              />
              <span className="w-12 text-right text-sm font-medium text-foreground tabular-nums">
                {watched ?? 0}%
              </span>
            </div>
            <div className="h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-primary transition-all"
                style={{ width: `${watched ?? 0}%` }}
              />
            </div>
          </div>
        </FormField>

        {/* Тэмдэглэл */}
        <FormField name="note" label="Тэмдэглэл">
          <textarea
            id="note"
            {...form.register("note")}
            placeholder="Явцтай холбоотой тэмдэглэл..."
            rows={2}
            className={inputClass}
          />
        </FormField>

        {serverError && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {serverError}
          </p>
        )}
        {success && (
          <p className="rounded-md border border-green-500/30 bg-green-500/10 px-3 py-2 text-sm text-green-700 dark:text-green-400">
            Явц амжилттай бүртгэгдлээ.
          </p>
        )}

        <FormActions
          onCancel={undefined}
          submitLabel="Явц бүртгэх"
          isLoading={isPending}
        />
      </form>
    </FormProvider>
  );
}
