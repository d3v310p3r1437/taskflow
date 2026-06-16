"use client";

import { useState, useTransition } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { Plus, Trash2, CalendarX, Pencil, Check, X } from "lucide-react";
import { toast } from "sonner";
import { addPublicHoliday, deletePublicHolidays, replacePublicHoliday } from "@/server/actions/public-holidays";
import { addPublicHolidaySchema, type AddPublicHolidayInput } from "@/lib/validators/public-holidays";
import { FormField, FormActions, inputClass, ConfirmDialog } from "@/components/shared";
import type { Resolver } from "react-hook-form";
import type { PublicHolidayRow } from "@/server/actions/public-holidays";

interface Props {
  holidays: PublicHolidayRow[];
  year:     number;
}

type HolidayGroup = {
  ids:       string[];
  name:      string;
  startDate: string;
  endDate:   string;
  count:     number;
};

const MONTH_NAMES = [
  "1-р сар", "2-р сар", "3-р сар", "4-р сар",
  "5-р сар", "6-р сар", "7-р сар", "8-р сар",
  "9-р сар", "10-р сар", "11-р сар", "12-р сар",
];

function isNextDay(a: string, b: string): boolean {
  const d = new Date(a + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10) === b;
}

function mergeConsecutive(holidays: PublicHolidayRow[]): HolidayGroup[] {
  if (holidays.length === 0) return [];
  const sorted = [...holidays].sort((a, b) => a.holidayDate.localeCompare(b.holidayDate));
  const groups: HolidayGroup[] = [];
  for (const h of sorted) {
    const last = groups[groups.length - 1];
    if (last && last.name === h.name && isNextDay(last.endDate, h.holidayDate)) {
      last.endDate = h.holidayDate;
      last.ids.push(h.id);
      last.count++;
    } else {
      groups.push({ ids: [h.id], name: h.name, startDate: h.holidayDate, endDate: h.holidayDate, count: 1 });
    }
  }
  return groups;
}

function groupByMonth(groups: HolidayGroup[]): Map<number, HolidayGroup[]> {
  const map = new Map<number, HolidayGroup[]>();
  for (const g of groups) {
    const month = new Date(g.startDate + "T00:00:00").getMonth();
    const arr   = map.get(month) ?? [];
    arr.push(g);
    map.set(month, arr);
  }
  return map;
}

function formatDateRange(g: HolidayGroup): string {
  const s = new Date(g.startDate + "T00:00:00");
  if (g.count === 1) return `${s.getMonth() + 1}/${s.getDate()}`;
  const e = new Date(g.endDate + "T00:00:00");
  return `${s.getMonth() + 1}/${s.getDate()} – ${e.getMonth() + 1}/${e.getDate()} · ${g.count} хоног`;
}

export function HolidaysClient({ holidays, year }: Props) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [deletingKey, setDeletingKey] = useState<string | null>(null);
  const [editingKey, setEditingKey]     = useState<string | null>(null);
  const [editingName, setEditingName]   = useState("");
  const [editingStart, setEditingStart] = useState("");
  const [editingEnd, setEditingEnd]     = useState("");

  const yearMin = `${year}-01-01`;
  const yearMax = `${year}-12-31`;

  const form = useForm<AddPublicHolidayInput>({
    resolver: zodResolver(addPublicHolidaySchema) as Resolver<AddPublicHolidayInput>,
    defaultValues: { startDate: "", endDate: "", name: "" },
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
      const added = result.data?.added ?? 0;
      toast.success(
        added === 0
          ? "Бүх огнооны баяр аль хэдийн бүртгэлтэй байна."
          : `${added} өдрийн амралт нэмэгдлээ.`,
      );
      form.reset();
      setShowForm(false);
      refresh();
    });
  }

  function startEdit(g: HolidayGroup) {
    setEditingKey(g.startDate);
    setEditingName(g.name);
    setEditingStart(g.startDate);
    setEditingEnd(g.endDate);
  }

  function cancelEdit() {
    setEditingKey(null);
    setEditingName("");
    setEditingStart("");
    setEditingEnd("");
  }

  function handleSaveEdit(g: HolidayGroup) {
    const trimmed = editingName.trim();
    if (!trimmed || !editingStart || !editingEnd) { cancelEdit(); return; }
    // Өөрчлөгдөөгүй бол хадгалахгүй
    if (trimmed === g.name && editingStart === g.startDate && editingEnd === g.endDate) {
      cancelEdit();
      return;
    }
    startTransition(async () => {
      const result = await replacePublicHoliday({
        ids:       g.ids,
        startDate: editingStart,
        endDate:   editingEnd,
        name:      trimmed,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Баяр шинэчлэгдлээ.");
      cancelEdit();
      refresh();
    });
  }

  function handleDelete(group: HolidayGroup) {
    startTransition(async () => {
      const result = await deletePublicHolidays(group.ids);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(group.count > 1 ? `${group.count} өдрийн амралт устгагдлаа.` : "Баяр устгагдлаа.");
      setDeletingKey(null);
      refresh();
    });
  }

  const allGroups = mergeConsecutive(holidays);
  const grouped   = groupByMonth(allGroups);

  return (
    <div className="space-y-6">
      {showForm ? (
        <div className="rounded-xl border border-border bg-card p-5">
          <h3 className="text-sm font-semibold text-foreground mb-4">Шинэ баяр нэмэх</h3>
          <FormProvider {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField name="startDate" label="Эхлэх огноо" required>
                  <input
                    type="date"
                    {...form.register("startDate")}
                    min={yearMin}
                    max={yearMax}
                    className={inputClass}
                    disabled={isPending}
                  />
                </FormField>
                <FormField name="endDate" label="Дуусах огноо" required>
                  <input
                    type="date"
                    {...form.register("endDate")}
                    min={yearMin}
                    max={yearMax}
                    className={inputClass}
                    disabled={isPending}
                  />
                </FormField>
                <FormField name="name" label="Баярын нэр" required>
                  <input
                    type="text"
                    {...form.register("name")}
                    placeholder="Жишээ: Цагаан сар"
                    className={inputClass}
                    disabled={isPending}
                  />
                </FormField>
              </div>

              <p className="text-xs text-muted-foreground">
                Нэг өдрийн баяр бол эхлэх = дуусах. Дээд тал нь 60 хоног.
              </p>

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
            .map(([month, groups]) => (
              <div key={month} className="rounded-xl border border-border bg-card overflow-hidden">
                <div className="px-4 py-2.5 border-b border-border bg-muted/30">
                  <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                    {MONTH_NAMES[month]}
                  </span>
                </div>
                <div className="divide-y divide-border">
                  {groups.map((g, gi) => {
                    const isEditing = editingKey === g.startDate;
                    return (
                      <div key={gi} className="flex items-center gap-3 px-4 py-3">
                        {isEditing ? (
                          <>
                            <div className="flex-1 flex flex-wrap items-center gap-2">
                              <input
                                autoFocus
                                type="text"
                                value={editingName}
                                onChange={(e) => setEditingName(e.target.value)}
                                onKeyDown={(e) => { if (e.key === "Escape") cancelEdit(); }}
                                disabled={isPending}
                                placeholder="Баярын нэр"
                                className="h-8 min-w-[120px] flex-1 rounded-md border border-primary bg-background px-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
                              />
                              <input
                                type="date"
                                value={editingStart}
                                min={yearMin}
                                max={yearMax}
                                onChange={(e) => setEditingStart(e.target.value)}
                                disabled={isPending}
                                className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
                              />
                              <span className="text-xs text-muted-foreground">–</span>
                              <input
                                type="date"
                                value={editingEnd}
                                min={editingStart || yearMin}
                                max={yearMax}
                                onChange={(e) => setEditingEnd(e.target.value)}
                                disabled={isPending}
                                className="h-8 rounded-md border border-border bg-background px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-50"
                              />
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => handleSaveEdit(g)}
                                disabled={isPending || !editingName.trim() || !editingStart || !editingEnd || editingEnd < editingStart}
                                className="rounded-md p-1.5 text-muted-foreground hover:bg-green-100 hover:text-green-700 dark:hover:bg-green-900/30 dark:hover:text-green-400 transition-colors disabled:opacity-40"
                                title="Хадгалах"
                              >
                                <Check className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={cancelEdit}
                                disabled={isPending}
                                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                                title="Болих"
                              >
                                <X className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium text-foreground truncate">{g.name}</p>
                              <p className="text-xs text-muted-foreground mt-0.5">{formatDateRange(g)}</p>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => startEdit(g)}
                                disabled={isPending}
                                className="rounded-md p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                                title="Нэр засах"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                              <button
                                onClick={() => setDeletingKey(g.startDate)}
                                disabled={isPending}
                                className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive transition-colors"
                                title="Устгах"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                              <ConfirmDialog
                                title={g.count > 1 ? `${g.count} өдрийн баяр устгах уу?` : "Баяр устгах уу?"}
                                description={
                                  g.count > 1
                                    ? `"${g.name}" (${formatDateRange(g)}) ${g.count} өдрийн амралтыг жагсаалтаас хасах уу?`
                                    : `"${g.name}" (${formatDateRange(g)}) амралтыг жагсаалтаас хасах уу?`
                                }
                                onConfirm={() => handleDelete(g)}
                                open={deletingKey === g.startDate}
                                onOpenChange={(v) => setDeletingKey(v ? g.startDate : null)}
                                variant="destructive"
                              />
                            </div>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
        </div>
      )}
    </div>
  );
}
