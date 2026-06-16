"use client";

import { useState, useTransition, useEffect } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { X, Plus, Info, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { grantLeaveSchema, type GrantLeaveInput } from "@/lib/validators/annual-leave";
import { grantLeaveDirectly } from "@/server/actions/annual-leave";
import { checkLeaveConflictsForProfile } from "@/server/actions/leave-rules";
import { countWorkDays, addWorkDays } from "@/lib/utils/leave-entitlement";
import { ConflictWarning } from "../../_components/ConflictWarning";
import type { Resolver } from "react-hook-form";
import type { LeaveBalanceRow } from "@/server/actions/annual-leave";
import type { ConflictResult } from "@/server/actions/leave-rules";

interface Props {
  employee:     LeaveBalanceRow;
  onSuccess:    () => void;
  orgHolidays?: string[];
}

export function GrantLeaveDialog({ employee, onSuccess, orgHolidays }: Props) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [previewDays, setPreviewDays] = useState<number | null>(null);
  const [canonicalEnd, setCanonicalEnd] = useState<string | null>(null);
  const [conflictResult, setConflictResult] = useState<ConflictResult | null>(null);
  const [pendingOverride, setPendingOverride] = useState<{ values: GrantLeaveInput; warning: string } | null>(null);

  const fullName = `${employee.lastName.charAt(0)}.${employee.firstName}`;

  const form = useForm<GrantLeaveInput>({
    resolver: zodResolver(grantLeaveSchema) as Resolver<GrantLeaveInput>,
    defaultValues: { employeeId: employee.profileId, startDate: "", endDate: "", reason: "" },
  });

  const startDate = form.watch("startDate");
  const endDate   = form.watch("endDate");

  // Work-day preview + canonical end_date тооцоолно
  useEffect(() => {
    if (startDate && endDate && endDate >= startDate) {
      const holidaySet = orgHolidays?.length ? new Set(orgHolidays) : undefined;
      const days = countWorkDays(
        new Date(startDate + "T00:00:00"),
        new Date(endDate   + "T00:00:00"),
        holidaySet,
      );
      if (days > 0) {
        setPreviewDays(days);
        const cEnd = addWorkDays(new Date(startDate + "T00:00:00"), days, holidaySet).toISOString().slice(0, 10);
        setCanonicalEnd(cEnd);
      } else {
        setPreviewDays(null);
        setCanonicalEnd(null);
      }
    } else {
      setPreviewDays(null);
      setCanonicalEnd(null);
    }
  }, [startDate, endDate, orgHolidays]);

  // Conflict check — debounced 600ms
  useEffect(() => {
    if (!startDate || !endDate || endDate < startDate || !employee.unitId) {
      setConflictResult(null);
      return;
    }
    const t = setTimeout(async () => {
      try {
        const result = await checkLeaveConflictsForProfile({
          profileId:  employee.profileId,
          orgUnitId:  employee.unitId,
          startDate,
          endDate,
        });
        setConflictResult(result);
      } catch {
        // silent
      }
    }, 600);
    return () => clearTimeout(t);
  }, [startDate, endDate, employee.profileId, employee.unitId]);

  function handleOpenChange(v: boolean) {
    if (!isPending) {
      setOpen(v);
      if (!v) {
        form.reset({ employeeId: employee.profileId, startDate: "", endDate: "", reason: "" });
        setServerError(null);
        setPreviewDays(null);
        setCanonicalEnd(null);
        setConflictResult(null);
        setPendingOverride(null);
      }
    }
  }

  function submitValues(values: GrantLeaveInput) {
    setServerError(null);
    startTransition(async () => {
      const result = await grantLeaveDirectly(values);
      if (!result.ok) {
        if (result.isWarning) {
          setPendingOverride({ values, warning: result.error });
          return;
        }
        if (result.fieldErrors) {
          for (const [f, msg] of Object.entries(result.fieldErrors)) {
            form.setError(f as keyof GrantLeaveInput, { message: msg });
          }
        }
        setServerError(result.error);
        return;
      }
      toast.success("Амралт амжилттай бүртгэгдлээ.");
      setOpen(false);
      onSuccess();
    });
  }

  function onSubmit(values: GrantLeaveInput) {
    setPendingOverride(null);
    submitValues(values);
  }

  function onConfirmOverride() {
    if (!pendingOverride) return;
    submitValues({ ...pendingOverride.values, forceOverride: true });
  }

  const exceedsBalance = previewDays !== null && previewDays > employee.remainingDays;

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-primary hover:text-primary transition-colors"
          title="Амралт олгох"
        >
          <Plus className="h-3.5 w-3.5" />
          Олгох
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>
          <Dialog.Title className="text-base font-semibold text-foreground">
            Амралт шууд олгох — {fullName}
          </Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted-foreground">
            Хүсэлтгүйгээр ажилтанд амралт шууд бүртгэнэ.
          </Dialog.Description>

          <div className="mt-3 flex items-center gap-2 rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            <Info className="h-3.5 w-3.5 shrink-0" />
            Нийт эрх: <span className="font-semibold text-foreground ml-1">{employee.entitlementDays} өдөр</span>
            <span className="mx-1">·</span>
            Ашигласан: <span className="font-semibold text-foreground ml-1">{employee.usedDays} өдөр</span>
            <span className="mx-1">·</span>
            Үлдэгдэл: <span className={`font-semibold ml-1 ${employee.remainingDays <= 0 ? "text-destructive" : "text-green-600 dark:text-green-400"}`}>{employee.remainingDays} өдөр</span>
          </div>

          {/* Warning override confirmation */}
          {pendingOverride ? (
            <div className="mt-4 space-y-4">
              <div className="rounded-lg border border-amber-300 bg-amber-50 dark:border-amber-700 dark:bg-amber-950/30 p-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600 dark:text-amber-400" />
                  <div className="text-sm text-amber-800 dark:text-amber-300">
                    <p className="font-medium mb-1">Бодлогын дүрмийн зөрчил</p>
                    <p>{pendingOverride.warning}</p>
                  </div>
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setPendingOverride(null)}
                  disabled={isPending}
                  className="rounded-lg border border-border px-4 py-2 text-sm text-muted-foreground hover:bg-muted transition-colors disabled:opacity-50"
                >
                  Болих
                </button>
                <button
                  type="button"
                  onClick={onConfirmOverride}
                  disabled={isPending}
                  className="rounded-lg bg-amber-500 px-4 py-2 text-sm font-medium text-white hover:bg-amber-600 transition-colors disabled:opacity-50"
                >
                  Үргэлжлүүлэх
                </button>
              </div>
            </div>
          ) : (
            <FormProvider {...form}>
              <form onSubmit={form.handleSubmit(onSubmit)} className="mt-4 space-y-4">
                <input type="hidden" {...form.register("employeeId")} />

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
                      min={startDate || undefined}
                      className={inputClass}
                      disabled={isPending}
                    />
                  </FormField>
                </div>

                {previewDays !== null && (
                  <div className={`rounded-lg px-3 py-2 text-sm space-y-0.5 ${exceedsBalance ? "bg-destructive/10 text-destructive" : "bg-primary/10 text-primary"}`}>
                    {exceedsBalance ? (
                      <p>⚠ Ажлын өдөр: {previewDays} — үлдэгдлээс ({employee.remainingDays} өдөр) хэтрэх тул хадгалах боломжгүй.</p>
                    ) : (
                      <p>✓ Ажлын өдөр: {previewDays} өдөр</p>
                    )}
                    {canonicalEnd && canonicalEnd !== endDate && (
                      <p className="text-xs opacity-80">
                        Хадгалагдах дуусах огноо: <span className="font-semibold">{canonicalEnd}</span>
                        {" "}(баяр/амралтын өдөр хасагдсан)
                      </p>
                    )}
                    {canonicalEnd && canonicalEnd.slice(0, 4) !== startDate.slice(0, 4) && (
                      <p className="text-xs font-medium">⚠ Амралт он дамнаж байна — хоногоо багасгана уу.</p>
                    )}
                  </div>
                )}

                {conflictResult && <ConflictWarning result={conflictResult} />}

                <FormField name="reason" label="Тайлбар">
                  <textarea
                    {...form.register("reason")}
                    rows={2}
                    placeholder="Шаардлагатай бол тайлбар оруулна уу..."
                    className={`${inputClass} resize-none`}
                    disabled={isPending}
                  />
                </FormField>

                {serverError && (
                  <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{serverError}</p>
                )}
                <FormActions
                  onCancel={() => handleOpenChange(false)}
                  isLoading={isPending}
                  submitLabel="Амралт бүртгэх"
                />
              </form>
            </FormProvider>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
