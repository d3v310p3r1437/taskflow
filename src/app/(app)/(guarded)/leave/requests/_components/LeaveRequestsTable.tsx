"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, X, CalendarRange, AlertTriangle, Ban } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { StatusBadge, EmptyState, FormField, FormActions, inputClass, DataCardField } from "@/components/shared";
import { ANNUAL_LEAVE_STATUS_LABELS } from "@/db/schema/annual-leave";
import { approveLeaveRequest, rejectLeaveRequest, cancelLeaveByHr } from "@/server/actions/annual-leave";
import { checkLeaveConflictsForProfile } from "@/server/actions/leave-rules";
import { rejectLeaveSchema, type RejectLeaveInput } from "@/lib/validators/annual-leave";
import { countWorkDays } from "@/lib/utils/leave-entitlement";
import { ubToday } from "@/lib/utils/tz";
import { ConflictWarning, hasConflictWarning } from "../../_components/ConflictWarning";
import type { LeaveRequestRow } from "@/server/actions/annual-leave";
import type { StatusVariant } from "@/components/shared";
import type { Resolver } from "react-hook-form";
import type { ConflictResult } from "@/server/actions/leave-rules";

const STATUS_VARIANT: Record<string, StatusVariant> = {
  pending:   "warning",
  approved:  "success",
  rejected:  "danger",
  cancelled: "neutral",
};

function fmtDate(d: string) {
  return new Date(d + "T00:00:00").toLocaleDateString("mn-MN", {
    year: "numeric", month: "2-digit", day: "2-digit",
  });
}

function todayISO() {
  return ubToday();
}

function addDays(iso: string, n: number): string {
  // UTC arithmetic: a local-midnight Date shifted back a day in UB browsers.
  const d = new Date(iso + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// ── Reject dialog ─────────────────────────────────────────────────

function RejectDialog({ requestId, onDone }: { requestId: string; onDone: () => void }) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<RejectLeaveInput>({
    resolver: zodResolver(rejectLeaveSchema) as Resolver<RejectLeaveInput>,
    defaultValues: { id: requestId, reviewNote: "" },
  });

  function handleOpenChange(v: boolean) {
    if (!isPending) {
      setOpen(v);
      if (!v) { form.reset({ id: requestId, reviewNote: "" }); setServerError(null); }
    }
  }

  function onSubmit(values: RejectLeaveInput) {
    setServerError(null);
    startTransition(async () => {
      const result = await rejectLeaveRequest(values);
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [f, msg] of Object.entries(result.fieldErrors)) {
            form.setError(f as keyof RejectLeaveInput, { message: msg });
          }
        }
        setServerError(result.error);
        return;
      }
      toast.success("Хүсэлт татгалзагдлаа.");
      setOpen(false);
      onDone();
    });
  }

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-destructive hover:text-destructive transition-colors"
          title="Татгалзах"
        >
          <X className="h-3.5 w-3.5" />
          Татгалзах
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>
          <Dialog.Title className="text-base font-semibold text-foreground">Амралт татгалзах</Dialog.Title>
          <Dialog.Description className="mt-1 text-sm text-muted-foreground">
            Татгалзах шалтгаанаа заавал бичнэ үү.
          </Dialog.Description>
          <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="mt-4 space-y-4">
              <FormField name="reviewNote" label="Татгалзах шалтгаан" required>
                <textarea
                  {...form.register("reviewNote")}
                  rows={3}
                  placeholder="Шалтгаанаа оруулна уу..."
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
                submitLabel="Татгалзах"
                submitVariant="destructive"
              />
            </form>
          </FormProvider>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ── Approve button with conflict pre-check ────────────────────────

function ApproveButton({ row, onDone }: { row: LeaveRequestRow; onDone: () => void }) {
  const [state, setState]           = useState<"idle" | "checking" | "approving">("idle");
  const [conflicts, setConflicts]   = useState<ConflictResult | null>(null);
  const [confirmOpen, setConfirmOpen] = useState(false);

  async function handleClick() {
    if (!row.employeeId) {
      await doApprove();
      return;
    }
    setState("checking");
    try {
      const result = await checkLeaveConflictsForProfile({
        profileId: row.employeeId,
        startDate: row.startDate,
        endDate:   row.endDate,
      });
      if (result && hasConflictWarning(result)) {
        setConflicts(result);
        setConfirmOpen(true);
        setState("idle");
      } else {
        await doApprove();
      }
    } catch {
      await doApprove();
    }
  }

  /** override = HR saw the overlap-rule conflict in the dialog and approves anyway (Q-41) */
  async function doApprove(override = false) {
    setState("approving");
    let reopen = false;
    try {
      const result = await approveLeaveRequest(row.id, override);
      if (result.ok) {
        toast.success("Амралтын хүсэлт зөвшөөрөгдлөө.");
        onDone();
      } else if (result.isWarning) {
        // a blocking conflict the pre-check did not show (data changed meanwhile) → ask HR again
        toast.warning(result.error);
        reopen = true;
      } else {
        toast.error(result.error);
      }
    } finally {
      setState("idle");
      setConfirmOpen(reopen);
    }
  }

  const isLoading = state === "checking" || state === "approving";

  return (
    <>
      <button
        onClick={handleClick}
        disabled={isLoading}
        className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-green-600 hover:text-green-600 transition-colors disabled:opacity-50"
      >
        {isLoading ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5" />
        )}
        {state === "checking" ? "Шалгаж байна..." : "Зөвшөөрөх"}
      </button>

      {/* Conflict confirm dialog */}
      <Dialog.Root open={confirmOpen} onOpenChange={(v) => { if (!isLoading) setConfirmOpen(v); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
          <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 space-y-4">
            <div className="flex items-start gap-3">
              <AlertTriangle className="h-5 w-5 text-amber-500 shrink-0 mt-0.5" />
              <div>
                <Dialog.Title className="text-base font-semibold text-foreground">
                  Давхцлын анхааруулга
                </Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                  Энэ хүсэлтийг батлахаас өмнө дараах зөрчлийг анхаарна уу.
                </Dialog.Description>
              </div>
            </div>

            {conflicts && <ConflictWarning result={conflicts} />}

            <div className="flex justify-end gap-2 pt-1">
              <button
                onClick={() => setConfirmOpen(false)}
                disabled={isLoading}
                className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors"
              >
                Болих
              </button>
              <button
                onClick={() => doApprove(true)}
                disabled={isLoading}
                className="flex items-center gap-2 rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700 disabled:opacity-50 transition-colors"
              >
                {state === "approving" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Батлах
              </button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

// ── HR Cancel dialog ──────────────────────────────────────────────

function HrCancelDialog({ row, onDone, orgHolidaysByYear }: { row: LeaveRequestRow; onDone: () => void; orgHolidaysByYear?: Record<number, string[]> }) {
  const [open, setOpen]         = useState(false);
  const [isPending, start]      = useTransition();
  const [serverError, setError] = useState<string | null>(null);
  const [cancelDate, setCancelDate] = useState<string>("");

  const today      = todayISO();
  const startDate  = row.startDate;
  const endDate    = row.endDate;
  // Тухайн амралтын жилийн баяруудыг авна — preview зөв байхын тулд
  const leaveYear  = parseInt(startDate.slice(0, 4), 10);
  const orgHolidays = orgHolidaysByYear?.[leaveYear];

  // Тохиолдол тодорхойлох
  const isFutureOrPending =
    row.status === "pending" ||
    (row.status === "approved" && startDate > today);

  const isInProgress =
    row.status === "approved" &&
    startDate <= today &&
    today < endDate;

  // Харагдах нөхцөл: pending, approved future, approved in-progress
  if (!isFutureOrPending && !isInProgress) return null;

  // cancelDate сонгоход ажлын өдрийн урьдчилсан тооцоо
  function calcPreview() {
    if (!cancelDate || isFutureOrPending) return null;
    const newEndDateISO = addDays(cancelDate, -1);
    if (newEndDateISO < startDate) {
      // cancelDate = startDate ирмэг → бүрэн цуцлах
      return { workedDays: 0, returnDays: row.workDays, isFull: true };
    }
    const s         = new Date(startDate   + "T00:00:00");
    const e         = new Date(newEndDateISO + "T00:00:00");
    const workedDays = countWorkDays(s, e, orgHolidays?.length ? new Set(orgHolidays) : undefined);
    const returnDays = Math.max(0, row.workDays - workedDays);
    return { workedDays, returnDays, isFull: false };
  }

  const preview = calcPreview();

  function handleOpenChange(v: boolean) {
    if (!isPending) {
      setOpen(v);
      if (!v) { setCancelDate(""); setError(null); }
    }
  }

  function handleConfirm() {
    setError(null);
    start(async () => {
      const result = await cancelLeaveByHr({
        id:         row.id,
        cancelDate: isInProgress ? (cancelDate || undefined) : undefined,
      });
      if (!result.ok) { setError(result.error); return; }
      toast.success("Амралт цуцлагдлаа.");
      setOpen(false);
      onDone();
    });
  }

  const canSubmit = isFutureOrPending || (isInProgress && cancelDate !== "");

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Trigger asChild>
        <button
          className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-destructive hover:text-destructive transition-colors"
          title="HR цуцлах"
        >
          <Ban className="h-3.5 w-3.5" />
          Цуцлах
        </button>
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/50 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl border border-border bg-card p-6 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 space-y-4">
          <Dialog.Close disabled={isPending} className="absolute right-4 top-4 rounded-sm opacity-70 hover:opacity-100 disabled:pointer-events-none">
            <X className="h-4 w-4" />
          </Dialog.Close>

          <div className="flex items-start gap-3">
            <Ban className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
            <div>
              <Dialog.Title className="text-base font-semibold text-foreground">
                {isFutureOrPending ? "Амралт цуцлах" : "Амралт хэсэгчилэн цуцлах"}
              </Dialog.Title>
              <Dialog.Description className="mt-1 text-sm text-muted-foreground">
                {isFutureOrPending
                  ? `${fmtDate(startDate)} — ${fmtDate(endDate)} (${row.workDays} ажлын өдөр) амралтыг бүрэн цуцлана.`
                  : `Амралт эхлэсэн байна (${fmtDate(startDate)} — ${fmtDate(endDate)}). Цуцлах огноог сонгоно уу.`
                }
              </Dialog.Description>
            </div>
          </div>

          {isInProgress && (
            <div className="space-y-3">
              <div>
                <label className="block text-sm font-medium text-foreground mb-1.5">
                  Цуцлах огноо <span className="text-destructive">*</span>
                </label>
                <input
                  type="date"
                  value={cancelDate}
                  min={today}
                  max={addDays(endDate, -1)}
                  onChange={(e) => setCancelDate(e.target.value)}
                  disabled={isPending}
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-muted-foreground">
                  Энэ өдрөөс эхлэн амралт дуусна. Сонгосон өдрийн өмнөх хүртэл ажлын өдрийг тооцно.
                </p>
              </div>

              {preview && (
                <div className={`rounded-lg px-4 py-3 text-sm space-y-1 ${preview.isFull ? "bg-destructive/10 text-destructive" : "bg-muted/60 text-foreground"}`}>
                  {preview.isFull ? (
                    <p>Сонгосон огноо эхлэх огноотой тэнцэж байгаа тул <strong>бүрэн цуцлагдах</strong> болно.</p>
                  ) : (
                    <>
                      <p>
                        <span className="font-medium">{preview.workedDays} ажлын өдөр</span> амарсан байна.
                      </p>
                      <p className="text-muted-foreground">
                        {preview.returnDays} өдрийн үлдэгдэл амралтын эрхэд буцна.
                        <span className="ml-1 text-xs">(стандарт баяраар тооцсон урьдчилсан тоо)</span>
                      </p>
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {serverError && (
            <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{serverError}</p>
          )}

          <div className="flex justify-end gap-2 pt-1">
            <button
              onClick={() => handleOpenChange(false)}
              disabled={isPending}
              className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50 transition-colors"
            >
              Болих
            </button>
            <button
              onClick={handleConfirm}
              disabled={isPending || !canSubmit}
              className="flex items-center gap-2 rounded-lg bg-destructive px-4 py-2 text-sm font-medium text-white hover:bg-destructive/90 disabled:opacity-50 transition-colors"
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {isFutureOrPending ? "Цуцлах" : "Хэсэгчилэн цуцлах"}
            </button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

// ── Shared cells ──────────────────────────────────────────────────

function renderStatusCell(row: LeaveRequestRow) {
  const isEarlyTerminated = row.earlyTerminated && row.status === "approved";
  return (
    <div className="flex flex-col items-end gap-1 md:items-start">
      <StatusBadge
        variant={STATUS_VARIANT[row.status] ?? "neutral"}
        label={ANNUAL_LEAVE_STATUS_LABELS[row.status as keyof typeof ANNUAL_LEAVE_STATUS_LABELS] ?? row.status}
        dot
      />
      {isEarlyTerminated && (
        <span className="inline-flex items-center rounded-md bg-amber-200 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:bg-amber-900/30 dark:text-amber-400">
          Хэсэгчилэн цуцлагдсан
        </span>
      )}
    </div>
  );
}

// ── Main table ────────────────────────────────────────────────────

interface Props {
  rows:               LeaveRequestRow[];
  orgHolidaysByYear?: Record<number, string[]>;
}

export function LeaveRequestsTable({ rows, orgHolidaysByYear }: Props) {
  const router = useRouter();

  function refresh() { router.refresh(); }

  function renderActions(row: LeaveRequestRow) {
    return (
      <div className="flex items-center gap-2 flex-wrap">
        {row.status === "pending" && (
          <>
            <ApproveButton row={row} onDone={refresh} />
            <RejectDialog requestId={row.id} onDone={refresh} />
          </>
        )}
        {(row.status === "pending" || row.status === "approved") && (
          <HrCancelDialog row={row} onDone={refresh} orgHolidaysByYear={orgHolidaysByYear} />
        )}
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={CalendarRange}
        title="Амралтын хүсэлт байхгүй"
        description="Одоогоор шийдвэрлэх хүсэлт байхгүй байна."
      />
    );
  }

  return (
    <>
      {/* Mobile: карт хэлбэр (<md) */}
      <div className="flex flex-col gap-3 md:hidden">
        {rows.map((row) => {
          const empName = row.employeeLastName
            ? `${row.employeeLastName.charAt(0)}.${row.employeeFirstName}`
            : "—";
          const isEarlyTerminated = row.earlyTerminated && row.status === "approved";

          return (
            <div
              key={row.id}
              className={`rounded-xl border border-border bg-card p-4 ${row.status === "cancelled" ? "opacity-60" : ""}`}
              style={{ boxShadow: "var(--shadow-sm)" }}
            >
              <p className="font-semibold text-foreground">{empName}</p>
              <div className="mt-3 border-t border-border pt-1">
                <DataCardField label="Огноо">
                  <span className="whitespace-nowrap">{fmtDate(row.startDate)} — {fmtDate(row.endDate)}</span>
                  {isEarlyTerminated && row.originalEndDate && (
                    <div className="text-xs text-muted-foreground/70 mt-0.5">
                      (анх: {fmtDate(row.originalEndDate)} хүртэл)
                    </div>
                  )}
                </DataCardField>
                <DataCardField label="Ажлын өдөр">
                  <span className="font-semibold text-foreground">{row.workDays} өдөр</span>
                </DataCardField>
                <DataCardField label="Шалтгаан">{row.reason ?? "—"}</DataCardField>
                <DataCardField label="Төлөв">{renderStatusCell(row)}</DataCardField>
                <DataCardField label="Илгээсэн">
                  {new Date(row.createdAt).toLocaleDateString("mn-MN")}
                </DataCardField>
              </div>
              {(row.status === "pending" || row.status === "approved") && (
                <div className="mt-2 flex flex-wrap justify-end gap-2 border-t border-border pt-2">
                  {renderActions(row)}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Table (md-с дээш) */}
      <div className="hidden md:block overflow-x-auto rounded-xl border border-border">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/40">
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Ажилтан</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Огноо</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Ажлын өдөр</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Шалтгаан</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Төлөв</th>
              <th className="px-4 py-3 text-left font-medium text-muted-foreground">Илгээсэн</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((row) => {
              const empName = row.employeeLastName
                ? `${row.employeeLastName.charAt(0)}.${row.employeeFirstName}`
                : "—";

              const isEarlyTerminated = row.earlyTerminated && row.status === "approved";

              return (
                <tr key={row.id} className={`hover:bg-muted/30 transition-colors ${row.status === "cancelled" ? "opacity-60" : ""}`}>
                  <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">{empName}</td>
                  <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                    {fmtDate(row.startDate)} — {fmtDate(row.endDate)}
                    {isEarlyTerminated && row.originalEndDate && (
                      <div className="text-xs text-muted-foreground/70 mt-0.5">
                        (анх: {fmtDate(row.originalEndDate)} хүртэл)
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 font-semibold text-foreground">{row.workDays} өдөр</td>
                  <td className="px-4 py-3 text-muted-foreground max-w-[160px] truncate">{row.reason ?? "—"}</td>
                  <td className="px-4 py-3">{renderStatusCell(row)}</td>
                  <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                    {new Date(row.createdAt).toLocaleDateString("mn-MN")}
                  </td>
                  <td className="px-4 py-3">{renderActions(row)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
