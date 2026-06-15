"use client";

import { useState, useTransition } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { Plus, Trash2, CalendarX } from "lucide-react";
import { toast } from "sonner";
import { addPublicHoliday, deletePublicHoliday } from "@/server/actions/public-holidays";
import { addPublicHolidaySchema, type AddPublicHolidayInput } from "@/lib/validators/public-holidays";
import { FormField, FormActions, inputClass, ConfirmDialog } from "@/components/shared";
import type { Resolver } from "react-hook-form";
import type { PublicHolidayRow } from "@/server/actions/public-holidays";

interface Props {
  holidays: PublicHolidayRow[];
  year:     number;
}

const MONTH_NAMES = [
  "1-р сар", "2-р сар", "3-р сар", "4-р сар",
  "5-р сар", "6-р сар", "7-р сар", "8-р сар",
  "9-р сар", "10-р сар", "11-р сар", "12-р сар",
];

function formatDate(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  return `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getDate()).padStart(2, "0")}`;
}

function groupByMonth(holidays: PublicHolidayRow[]): Map<number, PublicHolidayRow[]> {
  const map = new Map<number, PublicHolidayRow[]>();
  for (const h of holidays) {
    const month = new Date(h.holidayDate + "T00:00:00").getMonth();
    const arr   = map.get(month) ?? [];
    arr.push(h);
    map.set(month, arr);
  }
  return map;
}

export function HolidaysClient({ holidays, year }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const form = useForm<AddPublicHolidayInput>({
    resolver: zodResolver(addPublicHolidaySchema) as Resolver<AddPublicHolidayInput>,
    defaultValues: { holidayDate: "", name: "" },
  });

  function refresh() { router.refresh(); }

  function onSubmit(values: AddPublicHolidayInput) {
    setServerError(null);
    startTransition(async () => {
      const result = await addPublicHoliday(values);
      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [f, msg] of Object.entries(result.fieldErrors)) {
            form.setError(f as keyof AddPublicHolidayInput, { message: msg });
          }
        }
        setServerError(result.error);
        return;
      }
      toast.success("Баяр амжилттай нэмэгдлээ.");
      form.reset();
      setShowForm(false);
      refresh();
    });
  }

  function handleDelete(id: string) {
    startTransition(async () => {
      const result = await deletePublicHoliday(id);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Баяр устгагдлаа.");
      setDeletingId(null);
      refresh();
    });
  }

  const grouped = groupByMonth(holidays);

  return (
    <div className="space-y-6">
      {/* Add form toggle */}
      {showForm ? (
        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Шинэ баяр нэмэх</h3>
          <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField name="holidayDate" label="Огноо" required>
                  <input
                    type="date"
                    {...form.register("holidayDate")}
                    min={`${year}-01-01`}
                    max={`${year}-12-31`}
                    className={inputClass}
                    disabled={isPending}
                  />
                </FormField>
                <FormField name="name" label="Баярын нэр" required>
                  <input
                    type="text"
                    {...form.register("name")}
                    placeholder="Жишээ: Цагаан сарын нэгдүгээр өдөр"
                    className={inputClass}
                    disabled={isPending}
                  />
                </FormField>
              </div>

              {serverError && (
                <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">{serverError}</p>
              )}

              <FormActions
                onCancel={() => { setShowForm(false); form.reset(); setServerError(null); }}
                isLoading={isPending}
                submitLabel="Нэмэх"
              />
            </form>
          </FormProvider>
        </div>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-2.5 text-sm text-muted-foreground hover:border-primary hover:text-primary transition-colors"
        >
          <Plus className="h-4 w-4" />
          Баяр нэмэх
        </button>
      )}

      {/* Holiday list grouped by month */}
      {holidays.length === 0 ? (
        <div className="rounded-xl border border-border bg-card p-12 text-center">
          <CalendarX className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3" />
          <p className="text-sm font-medium text-foreground">{year} онд баяр амралт бүртгэлгүй байна</p>
          <p className="text-xs text-muted-foreground mt-1">Дээрх товчийг дарж нэмнэ үү.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {Array.from(grouped.entries())
            .sort(([a], [b]) => a - b)
            .map(([month, items]) => (
              <div key={month} className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="px-4 py-2.5 border-b border-border bg-muted/30">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {MONTH_NAMES[month]}
                  </span>
                </div>
                <div className="divide-y divide-border">
                  {items.map((h) => (
                    <div key={h.id} className="flex items-center justify-between px-4 py-3">
                      <div>
                        <p className="text-sm font-medium text-foreground">{h.name}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{formatDate(h.holidayDate)}</p>
                      </div>
                      <div>
                        <button
                          onClick={() => setDeletingId(h.id)}
                          className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                          title="Устгах"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                        <ConfirmDialog
                          title="Баяр устгах уу?"
                          description={`"${h.name}" (${formatDate(h.holidayDate)}) амралтын өдрийг жагсаалтаас хасах уу?`}
                          onConfirm={() => handleDelete(h.id)}
                          open={deletingId === h.id}
                          onOpenChange={(v) => setDeletingId(v ? h.id : null)}
                          variant="destructive"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
