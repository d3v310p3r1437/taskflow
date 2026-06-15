"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Loader2, X, CalendarRange } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { StatusBadge, EmptyState, FormField, FormActions, inputClass } from "@/components/shared";
import { ANNUAL_LEAVE_STATUS_LABELS } from "@/db/schema/annual-leave";
import { approveLeaveRequest, rejectLeaveRequest } from "@/server/actions/annual-leave";
import { rejectLeaveSchema, type RejectLeaveInput } from "@/lib/validators/annual-leave";
import type { LeaveRequestRow } from "@/server/actions/annual-leave";
import type { StatusVariant } from "@/components/shared";
import type { Resolver } from "react-hook-form";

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

// ── Main table ────────────────────────────────────────────────────

interface Props {
  rows: LeaveRequestRow[];
}

export function LeaveRequestsTable({ rows }: Props) {
  const router = useRouter();
  const [approving, setApproving] = useState<string | null>(null);

  function refresh() { router.refresh(); }

  async function handleApprove(id: string) {
    setApproving(id);
    try {
      const result = await approveLeaveRequest(id);
      if (!result.ok) {
        toast.error(result.error);
      } else {
        toast.success("Амралтын хүсэлт зөвшөөрөгдлөө.");
        refresh();
      }
    } finally {
      setApproving(null);
    }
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
    <div className="overflow-hidden rounded-xl border border-border">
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
            const isApprovingThis = approving === row.id;

            return (
              <tr key={row.id} className={`hover:bg-muted/30 transition-colors ${row.status === "cancelled" ? "opacity-60" : ""}`}>
                <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">{empName}</td>
                <td className="px-4 py-3 text-muted-foreground whitespace-nowrap">
                  {fmtDate(row.startDate)} — {fmtDate(row.endDate)}
                </td>
                <td className="px-4 py-3 font-semibold text-foreground">{row.workDays} өдөр</td>
                <td className="px-4 py-3 text-muted-foreground max-w-[160px] truncate">{row.reason ?? "—"}</td>
                <td className="px-4 py-3">
                  <StatusBadge
                    variant={STATUS_VARIANT[row.status] ?? "neutral"}
                    label={ANNUAL_LEAVE_STATUS_LABELS[row.status as keyof typeof ANNUAL_LEAVE_STATUS_LABELS] ?? row.status}
                    dot
                  />
                </td>
                <td className="px-4 py-3 text-xs text-muted-foreground whitespace-nowrap">
                  {new Date(row.createdAt).toLocaleDateString("mn-MN")}
                </td>
                <td className="px-4 py-3">
                  {row.status === "pending" && (
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleApprove(row.id)}
                        disabled={isApprovingThis}
                        className="flex items-center gap-1 rounded-md border border-border px-2.5 py-1.5 text-xs font-medium text-muted-foreground hover:border-green-600 hover:text-green-600 transition-colors disabled:opacity-50"
                      >
                        {isApprovingThis ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-3.5 w-3.5" />
                        )}
                        Зөвшөөрөх
                      </button>
                      <RejectDialog requestId={row.id} onDone={refresh} />
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
