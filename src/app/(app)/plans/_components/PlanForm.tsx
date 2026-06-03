"use client";

import { useState, useTransition, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import { FormField, FormActions, inputClass } from "@/components/shared";
import { planFormSchema, type PlanFormValues } from "@/lib/validators/plans";
import { createPlan, updatePlan } from "@/server/actions/plans";

interface OrgUnitOption { id: string; name: string }

interface PlanData {
  id: string;
  title: string;
  description: string | null;
  periodType: "yearly" | "quarterly" | "monthly";
  periodYear: number;
  periodQuarter: number | null;
  periodMonth: number | null;
  orgUnitId: string | null;
  startDate: string;
  endDate: string;
  usesWeighting: boolean;
  status: "draft" | "active" | "closed";
}

interface PlanFormProps {
  plan?: PlanData;
  orgUnits: OrgUnitOption[];
  defaultOrgUnitId?: string;
}

const CURRENT_YEAR = new Date().getFullYear();
const YEARS = Array.from({ length: 11 }, (_, i) => CURRENT_YEAR - 2 + i);
const QUARTERS = [
  { value: 1, label: "I улирал" },
  { value: 2, label: "II улирал" },
  { value: 3, label: "III улирал" },
  { value: 4, label: "IV улирал" },
];
const MONTHS = [
  { value: 1,  label: "1-р сар" },
  { value: 2,  label: "2-р сар" },
  { value: 3,  label: "3-р сар" },
  { value: 4,  label: "4-р сар" },
  { value: 5,  label: "5-р сар" },
  { value: 6,  label: "6-р сар" },
  { value: 7,  label: "7-р сар" },
  { value: 8,  label: "8-р сар" },
  { value: 9,  label: "9-р сар" },
  { value: 10, label: "10-р сар" },
  { value: 11, label: "11-р сар" },
  { value: 12, label: "12-р сар" },
];

// ── Date auto-fill helpers ────────────────────────────────────

function pad2(n: number) { return String(n).padStart(2, "0"); }

/** Returns the last calendar day of a 1-indexed month */
function lastDay(year: number, month: number) {
  return new Date(year, month, 0).getDate();
}

type DateRange = { start: string; end: string };

function computeAutoFillDates(
  periodType: string,
  rawYear: unknown,
  rawQuarter: unknown,
  rawMonth: unknown
): DateRange | null {
  const year = Number(rawYear);
  if (!year || year < 2000) return null;

  if (periodType === "yearly") {
    return { start: `${year}-01-01`, end: `${year}-12-31` };
  }

  if (periodType === "quarterly") {
    const q = Number(rawQuarter);
    if (!q || q < 1 || q > 4) return null;
    const startMonth = (q - 1) * 3 + 1;
    const endMonth   = q * 3;
    return {
      start: `${year}-${pad2(startMonth)}-01`,
      end:   `${year}-${pad2(endMonth)}-${pad2(lastDay(year, endMonth))}`,
    };
  }

  if (periodType === "monthly") {
    const m = Number(rawMonth);
    if (!m || m < 1 || m > 12) return null;
    return {
      start: `${year}-${pad2(m)}-01`,
      end:   `${year}-${pad2(m)}-${pad2(lastDay(year, m))}`,
    };
  }

  return null;
}

// ── Component ─────────────────────────────────────────────────

export function PlanForm({ plan, orgUnits, defaultOrgUnitId }: PlanFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<PlanFormValues>({
    resolver: zodResolver(planFormSchema) as Resolver<PlanFormValues>,
    defaultValues: {
      title:         plan?.title ?? "",
      description:   plan?.description ?? "",
      periodType:    plan?.periodType ?? "yearly",
      periodYear:    plan?.periodYear ?? CURRENT_YEAR,
      periodQuarter: plan?.periodQuarter ?? null,
      periodMonth:   plan?.periodMonth ?? null,
      // Use "" so <select> renders the empty first option for null orgUnitId
      orgUnitId:     plan?.orgUnitId ?? defaultOrgUnitId ?? "",
      startDate:     plan?.startDate ?? "",
      endDate:       plan?.endDate ?? "",
      usesWeighting: plan?.usesWeighting ?? false,
      status:        plan?.status ?? "draft",
    },
  });

  const periodType    = form.watch("periodType");
  const periodYear    = form.watch("periodYear");
  const periodQuarter = form.watch("periodQuarter");
  const periodMonth   = form.watch("periodMonth");
  const isClosed      = plan?.status === "closed";

  // Tracks the dates we last auto-filled so we know if the user manually edited them
  const lastAutoRef = useRef<DateRange | null>(null);

  useEffect(() => {
    const dates = computeAutoFillDates(periodType, periodYear, periodQuarter, periodMonth);
    if (!dates) return;

    const curStart = form.getValues("startDate");
    const curEnd   = form.getValues("endDate");
    const prev     = lastAutoRef.current;

    // Fill if empty OR if still matches our previous auto-fill (user hasn't manually changed it)
    if (!curStart || curStart === prev?.start) {
      form.setValue("startDate", dates.start, { shouldDirty: true, shouldValidate: false });
    }
    if (!curEnd || curEnd === prev?.end) {
      form.setValue("endDate", dates.end, { shouldDirty: true, shouldValidate: false });
    }

    lastAutoRef.current = dates;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [periodType, periodYear, periodQuarter, periodMonth]);

  function onSubmit(values: PlanFormValues) {
    setServerError(null);
    const fd = new FormData();
    fd.append("title", values.title);
    if (values.description) fd.append("description", values.description);
    fd.append("periodType", values.periodType);
    fd.append("periodYear", String(values.periodYear));
    if (values.periodType === "quarterly" && values.periodQuarter != null)
      fd.append("periodQuarter", String(values.periodQuarter));
    if (values.periodType === "monthly" && values.periodMonth != null)
      fd.append("periodMonth", String(values.periodMonth));
    if (values.orgUnitId) fd.append("orgUnitId", values.orgUnitId);
    fd.append("startDate", values.startDate);
    fd.append("endDate", values.endDate);
    fd.append("usesWeighting", String(values.usesWeighting));
    fd.append("status", values.status);

    startTransition(async () => {
      const result = plan
        ? await updatePlan(plan.id, fd)
        : await createPlan(fd);

      if (!result.ok) {
        if (result.fieldErrors) {
          for (const [field, message] of Object.entries(result.fieldErrors)) {
            form.setError(field as keyof PlanFormValues, { message });
          }
        }
        setServerError(result.error);
        return;
      }
      router.push("/plans");
      router.refresh();
    });
  }

  return (
    <FormProvider {...form}>
      <form onSubmit={form.handleSubmit(onSubmit)} className="max-w-2xl space-y-5">
        {/* Гарчиг */}
        <FormField name="title" label="Гарчиг" required>
          <input
            id="title"
            {...form.register("title")}
            placeholder="Жишээ: 2025 оны жилийн төлөвлөгөө"
            className={inputClass}
            disabled={isClosed}
          />
        </FormField>

        {/* Тайлбар */}
        <FormField name="description" label="Тайлбар">
          <textarea
            id="description"
            {...form.register("description")}
            placeholder="Төлөвлөгөөний тухай товч тайлбар..."
            rows={3}
            className={inputClass}
            disabled={isClosed}
          />
        </FormField>

        {/* Хугацааны төрөл + он */}
        <div className="grid grid-cols-2 gap-4">
          <FormField name="periodType" label="Хугацааны төрөл" required>
            <select
              id="periodType"
              {...form.register("periodType")}
              className={inputClass}
              disabled={isClosed}
            >
              <option value="yearly">Жилийн</option>
              <option value="quarterly">Улирлын</option>
              <option value="monthly">Сарын</option>
            </select>
          </FormField>

          <FormField name="periodYear" label="Он" required>
            <select
              id="periodYear"
              {...form.register("periodYear")}
              className={inputClass}
              disabled={isClosed}
            >
              {YEARS.map((y) => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
          </FormField>
        </div>

        {/* Улирал (periodType=quarterly үед) */}
        {periodType === "quarterly" && (
          <FormField name="periodQuarter" label="Улирал" required>
            <select
              id="periodQuarter"
              {...form.register("periodQuarter")}
              className={inputClass}
              disabled={isClosed}
            >
              <option value="">— Улирал сонгох —</option>
              {QUARTERS.map((q) => (
                <option key={q.value} value={q.value}>{q.label}</option>
              ))}
            </select>
          </FormField>
        )}

        {/* Сар (periodType=monthly үед) */}
        {periodType === "monthly" && (
          <FormField name="periodMonth" label="Сар" required>
            <select
              id="periodMonth"
              {...form.register("periodMonth")}
              className={inputClass}
              disabled={isClosed}
            >
              <option value="">— Сар сонгох —</option>
              {MONTHS.map((mo) => (
                <option key={mo.value} value={mo.value}>{mo.label}</option>
              ))}
            </select>
          </FormField>
        )}

        {/* Нэгж */}
        <FormField name="orgUnitId" label="Нэгж">
          <select
            id="orgUnitId"
            {...form.register("orgUnitId")}
            className={inputClass}
            disabled={isClosed}
          >
            <option value="">Байгууллагын хэмжээнд</option>
            {orgUnits.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </FormField>

        {/* Эхлэх — Дуусах огноо */}
        <div className="grid grid-cols-2 gap-4">
          <FormField name="startDate" label="Эхлэх огноо" required>
            <input
              id="startDate"
              type="date"
              {...form.register("startDate")}
              className={inputClass}
              disabled={isClosed}
            />
          </FormField>
          <FormField name="endDate" label="Дуусах огноо" required>
            <input
              id="endDate"
              type="date"
              {...form.register("endDate")}
              className={inputClass}
              disabled={isClosed}
            />
          </FormField>
        </div>

        {/* Жин ашиглах */}
        <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/30 p-4">
          <input
            id="usesWeighting"
            type="checkbox"
            {...form.register("usesWeighting")}
            disabled={isClosed}
            className="mt-0.5 h-4 w-4 rounded border-border accent-primary"
          />
          <div>
            <label
              htmlFor="usesWeighting"
              className="cursor-pointer text-sm font-medium text-foreground"
            >
              Зорилтын жин ашиглах
            </label>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Асаавал зорилт бүр жинтэй, нийлэгдсэн жин 100% байх ёстой.
              Унтраавал зорилтуудыг тэнцүү гэж үзнэ.
            </p>
          </div>
        </div>

        {/* Статус */}
        <FormField name="status" label="Статус" required>
          <select
            id="status"
            {...form.register("status")}
            className={inputClass}
            disabled={isClosed}
          >
            <option value="draft">Ноорог</option>
            <option value="active">Идэвхтэй</option>
            <option value="closed">Хаагдсан</option>
          </select>
        </FormField>

        {isClosed && (
          <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            Хаагдсан төлөвлөгөөг засах боломжгүй.
          </p>
        )}

        {serverError && !isClosed && (
          <p className="rounded-md border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {serverError}
          </p>
        )}

        {!isClosed && (
          <FormActions
            onCancel={() => router.push("/plans")}
            submitLabel={plan ? "Хадгалах" : "Нэмэх"}
            isLoading={isPending}
          />
        )}
      </form>
    </FormProvider>
  );
}
