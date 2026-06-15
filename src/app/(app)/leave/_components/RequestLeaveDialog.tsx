"use client";

import { useState, useTransition, useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, X, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { requestLeaveSchema, type RequestLeaveInput } from "@/lib/validators/annual-leave";
import { requestLeave } from "@/server/actions/annual-leave";
import { checkLeaveConflictsAsEmployee } from "@/server/actions/leave-rules";
import { countWorkDays, addWorkDays } from "@/lib/utils/leave-entitlement";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { ConflictWarning } from "./ConflictWarning";
import type { Resolver } from "react-hook-form";
import type { ConflictResult } from "@/server/actions/leave-rules";

interface Props {
  remainingDays: number;
  orgHolidays?:  string[];
  onSuccess: () => void;
}

export function RequestLeaveDialog({ remainingDays, orgHolidays, onSuccess }: Props) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [previewDays, setPreviewDays] = useState<number | null>(null);
  const [conflictResult, setConflictResult] = useState<ConflictResult | null>(null);

  const form = useForm<RequestLeaveInput>({
    resolver: zodResolver(requestLeaveSchema) as Resolver<RequestLeaveInput>,
    defaultValues: { startDate: "", endDate: "", reason: "" },
  });

  const watchStart = form.watch("startDate");
  const watchEnd   = form.watch("endDate");

  // Auto-fill endDate when startDate changes: suggest spending all remaining days
  useEffect(() => {
    if (!watchStart || remainingDays <= 0) return;
    const s = new Date(watchStart + "T00:00:00");
    if (isNaN(s.getTime())) return;
    const end  = addWorkDays(s, remainingDays, new Set(orgHolidays));
    const yyyy = end.getFullYear();
    const mm   = String(end.getMonth() + 1).padStart(2, "0");
    const dd   = String(end.getDate()).padStart(2, "0");
    form.setValue("endDate", `${yyyy}-${mm}-${dd}`, { shouldValidate: false });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchStart]);

  // Work-day preview
  useEffect(() => {
    if (watchStart && watchEnd && watchEnd >= watchStart) {
      const s = new Date(watchStart + "T00:00:00");
      const e = new Date(watchEnd   + "T00:00:00");
      setPreviewDays(countWorkDays(s, e, new Set(orgHolidays)));
    } else {
      setPreviewDays(null);
    }
  }, [watchStart, watchEnd, orgHolidays]);

  // Conflict check — debounced 600ms
  useEffect(() => {
    if (!watchStart || !watchEnd || watchEnd < watchStart) {
      setConflictResult(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const result = await checkLeaveConflictsAsEmployee({ startDate: watchStart, endDate: watchEnd });
        setConflictResult(result);
      } catch {
        // silent — conflict check is best-effort
      }
    }, 600);
    return () => clearTimeout(t);
  }, [watchStart, watchEnd]);

  function handleOpenChange(v: boolean) {
    if (!isPending) {
      setOpen(v);
      if (!v) {
        form.reset();
        setServerError(null);
        setPreviewDays(null);
        setConflictResult(null);
      }
    }
  }

  function onSubmit(values: RequestLeaveInput) {
    setServerError(null);
    startTransition(async () => {
      const result = await requestLeave(values);
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, msg] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof RequestLeaveInput, { message: msg });
          }
        }
        setServerError(result.error);
        return;
      }
      toast.success("Амралтын хүсэлт амжилттай илгээгдлээ.");
      setOpen(false);
      form.reset();
      setPreviewDays(null);
      setConflictResult(null);
      onSuccess();
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors">
          <Plus className="h-4 w-4" />
          Амралт хүсэх
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close
            disabled={isPending}
            className="absolute right-4 top-4 rounded-sm opacity-70 transition-opacity hover:opacity-100 disabled:pointer-events-none"
          >
            <X className="h-4 w-4" />
          </Dialog.Close>

          <Dialog.Title className="text-base font-semibold text-foreground">
            Ээлжийн амралт хүсэх
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted-foreground">
            Боломжтой үлдэгдэл:{" "}
            <span className="font-semibold text-foreground">{remainingDays} өдөр</span>
          </Dialog.Description>

          <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <FormField name="startDate" label="Эхлэх огноо" required>
                  <input
                    type="date"
                    {...form.register("startDate")}
                    className={inputClass}
                    disabled={isPending}
                  />
                </FormField>
                <FormField name="endDate" label="Дуусах огноо" required>
                  <input
                    type="date"
                    {...form.register("endDate")}
                    min={watchStart || undefined}
                    className={inputClass}
                    disabled={isPending}
                  />
                </FormField>
              </div>

              {previewDays !== null && (
                <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
                  <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="text-muted-foreground">Ажлын өдөр:</span>
                  <span className={`font-semibold ${previewDays > remainingDays ? "text-destructive" : "text-foreground"}`}>
                    {previewDays} өдөр
                  </span>
                  {previewDays > remainingDays && (
                    <span className="ml-1 text-xs text-destructive">(эрх хүрэлцэхгүй)</span>
                  )}
                </div>
              )}

              {conflictResult && <ConflictWarning result={conflictResult} />}

              <FormField name="reason" label="Шалтгаан (заавал биш)">
                <textarea
                  {...form.register("reason")}
                  rows={3}
                  placeholder="Амрах шалтгаанаа бичнэ үү..."
                  className={`${inputClass} resize-none`}
                  disabled={isPending}
                />
              </FormField>

              {serverError && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {serverError}
                </p>
              )}

              <FormActions
                onCancel={() => handleOpenChange(false)}
                isLoading={isPending}
                submitLabel="Илгээх"
              />
            </form>
          </FormProvider>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
