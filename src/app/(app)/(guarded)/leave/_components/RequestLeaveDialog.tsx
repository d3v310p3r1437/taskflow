"use client";

import { useState, useTransition, useEffect, useMemo, useRef } from "react";
import { useSearchParams } from "next/navigation";
import * as Dialog from "@radix-ui/react-dialog";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2, Plus, X, CalendarDays } from "lucide-react";
import { toast } from "sonner";
import { requestLeaveSchema, type RequestLeaveInput } from "@/lib/validators/annual-leave";
import { requestLeave } from "@/server/actions/annual-leave";
import { checkLeaveConflictsAsEmployee } from "@/server/actions/leave-rules";
import { getDelegationCandidates, type DelegationCandidate } from "@/server/actions/delegations";
import { countWorkDays, addWorkDays, toLocalDateStr } from "@/lib/utils/leave-entitlement";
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
  // «＋ → Амралт хүсэх» on a phone links to ?new=1; the param is dropped at once so a reload does not reopen the form
  const askedByLink = useSearchParams().get("new") === "1";
  useEffect(() => {
    if (!askedByLink) return;
    setOpen(true);
    window.history.replaceState(null, "", "/leave?tab=my");
  }, [askedByLink]);
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [conflictResult, setConflictResult] = useState<ConflictResult | null>(null);
  // endDate — зөвхөн UI convenience input, form-д ордоггүй
  const [endDateInput, setEndDateInput] = useState("");
  // Хэрэглэгч workDays-г гараар өөрчилсөн эсэх — startDate солигдоход default reset хийхгүйн тулд
  const workDaysUserTouched = useRef(false);
  // RM-04: substitute picker — loaded the first time the dialog opens
  const [candidates, setCandidates] = useState<DelegationCandidate[] | null>(null);
  useEffect(() => {
    if (!open || candidates !== null) return;
    getDelegationCandidates().then(setCandidates).catch(() => setCandidates([]));
  }, [open, candidates]);

  const holidaySet = useMemo(
    () => (orgHolidays?.length ? new Set(orgHolidays) : undefined),
    [orgHolidays],
  );

  const form = useForm<RequestLeaveInput>({
    resolver: zodResolver(requestLeaveSchema) as Resolver<RequestLeaveInput>,
    defaultValues: { startDate: "", workDays: remainingDays > 0 ? remainingDays : 1, reason: "" },
  });

  const watchStart    = form.watch("startDate");
  const watchWorkDays = form.watch("workDays");

  // startDate солигдоход: хэрэглэгч workDays гараар өөрчлөөгүй бол л default-д reset хийнэ
  useEffect(() => {
    if (!watchStart) return;
    if (!workDaysUserTouched.current && remainingDays > 0) {
      form.setValue("workDays", remainingDays, { shouldValidate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchStart]);

  // workDays өөрчлөгдөхөд → canonical endDate тооцоолж endDateInput шинэчилнэ
  useEffect(() => {
    if (!watchStart || !watchWorkDays || watchWorkDays <= 0) {
      setEndDateInput("");
      return;
    }
    const s = new Date(watchStart + "T00:00:00");
    if (isNaN(s.getTime())) { setEndDateInput(""); return; }
    const end = addWorkDays(s, watchWorkDays, holidaySet);
    setEndDateInput(toLocalDateStr(end));
  }, [watchStart, watchWorkDays, holidaySet]);

  // endDateInput гараар өөрчлөгдөхөд → workDays дахин тооцоолно (хоёр чиглэлт)
  function handleEndDateChange(end: string) {
    setEndDateInput(end);
    workDaysUserTouched.current = true;
    if (!watchStart || !end || end < watchStart) return;
    const days = countWorkDays(
      new Date(watchStart + "T00:00:00"),
      new Date(end + "T00:00:00"),
      holidaySet,
    );
    if (days > 0) form.setValue("workDays", days, { shouldValidate: true });
  }

  // Conflict check — endDateInput-аар, debounced 600ms
  useEffect(() => {
    if (!watchStart || !endDateInput || endDateInput < watchStart) {
      setConflictResult(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const result = await checkLeaveConflictsAsEmployee({ startDate: watchStart, endDate: endDateInput });
        setConflictResult(result);
      } catch {
        // silent
      }
    }, 600);
    return () => clearTimeout(t);
  }, [watchStart, endDateInput]);

  function handleOpenChange(v: boolean) {
    if (!isPending) {
      setOpen(v);
      if (!v) {
        form.reset({ startDate: "", workDays: remainingDays > 0 ? remainingDays : 1, reason: "" });
        workDaysUserTouched.current = false;
        setServerError(null);
        setEndDateInput("");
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
      form.reset({ startDate: "", workDays: remainingDays > 0 ? remainingDays : 1, reason: "" });
      workDaysUserTouched.current = false;
      setEndDateInput("");
      setConflictResult(null);
      onSuccess();
    });
  }

  const exceedsBalance = watchWorkDays > remainingDays;

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90 transition-colors">
          <Plus className="h-4 w-4" />
          Амралт хүсэх
        </button>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-overlay data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 max-h-[90dvh] w-full max-w-md overflow-y-auto -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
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

              {/* Эхлэх огноо */}
              <FormField name="startDate" label="Эхлэх огноо" required>
                <input
                  type="date"
                  {...form.register("startDate")}
                  className={inputClass}
                  disabled={isPending}
                />
              </FormField>

              {/* Ажлын өдрийн тоо + дуусах огноо хоёр чиглэлт */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <FormField name="workDays" label="Ажлын өдөр" required>
                  <input
                    type="number"
                    min={1}
                    max={365}
                    {...form.register("workDays", {
                      valueAsNumber: true,
                      onChange: () => { workDaysUserTouched.current = true; },
                    })}
                    className={inputClass}
                    disabled={isPending}
                  />
                </FormField>

                <div className="flex flex-col gap-1">
                  <label className="text-xs font-medium text-muted-foreground">
                    Дуусах огноо
                    <span className="ml-1 text-muted-foreground">(авто)</span>
                  </label>
                  <input
                    type="date"
                    value={endDateInput}
                    min={watchStart || undefined}
                    onChange={(e) => handleEndDateChange(e.target.value)}
                    className={inputClass}
                    disabled={isPending}
                  />
                </div>
              </div>

              {/* Ажлын өдөр / эрх хэтрэх анхааруулга */}
              {watchWorkDays > 0 && endDateInput && (
                <div className="flex items-center gap-2 rounded-lg bg-muted px-3 py-2 text-sm">
                  <CalendarDays className="h-4 w-4 text-muted-foreground shrink-0" />
                  <span className="text-muted-foreground">Сүүлийн өдөр:</span>
                  <span className="font-semibold text-foreground">{endDateInput}</span>
                  {exceedsBalance && (
                    <span className="ml-auto text-xs text-danger-emphasis">(эрх хүрэлцэхгүй)</span>
                  )}
                </div>
              )}

              {conflictResult && <ConflictWarning result={conflictResult} />}

              <FormField name="substituteUserId" label="Орлогч (заавал биш)">
                <select
                  {...form.register("substituteUserId")}
                  className={inputClass}
                  disabled={isPending || candidates === null}
                >
                  <option value="">{candidates === null ? "Ачаалж байна…" : "— Сонгохгүй —"}</option>
                  {(candidates ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
                <p className="mt-1 text-xs text-muted-foreground">Амралт батлагдвал энэ хүн таны өгсөн даалгавар, ирсэн хүсэлтийг таны оронд шийдэх эрхтэй болно.</p>
              </FormField>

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
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-danger-emphasis">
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
