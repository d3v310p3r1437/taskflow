"use client";

import { useState, useTransition, useMemo } from "react";
import { useForm, FormProvider } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import type { Resolver } from "react-hook-form";
import { CheckCircle2, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { FormError, inputClass } from "@/components/shared";
import {
  criteriaWeightFormSchema,
  gradeScaleFormSchema,
  detectGradeOverlaps,
  detectGradeGaps,
  type CriteriaWeightFormValues,
  type GradeScaleFormValues,
} from "@/lib/validators/evaluation-config";
import {
  updateCriteriaWeights,
  updateGradeScale,
  type CriteriaRow,
  type GradeScaleRow,
} from "@/server/actions/evaluation-config";

// ── Criteria Weight Form ──────────────────────────────────────

function CriteriaWeightForm({ initialData }: { initialData: CriteriaRow[] }) {
  const ordered = (["plan_fulfillment", "director_tasks"] as const)
    .map((key) => initialData.find((c) => c.key === key))
    .filter(Boolean) as CriteriaRow[];

  const form = useForm<CriteriaWeightFormValues>({
    resolver: zodResolver(
      criteriaWeightFormSchema
    ) as Resolver<CriteriaWeightFormValues>,
    defaultValues: {
      weights: ordered.map((c) => ({ key: c.key, weight: parseFloat(c.weight) })),
    },
  });

  const [isPending, startTransition] = useTransition();
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  const weights = form.watch("weights");
  const total = weights.reduce((s, w) => s + (Number(w.weight) || 0), 0);
  const totalOk = Math.abs(total - 100) < 0.01;

  function onSubmit(data: CriteriaWeightFormValues) {
    setServerError(null);
    setSavedAt(null);
    startTransition(async () => {
      const result = await updateCriteriaWeights(data.weights);
      if (result.ok) {
        setSavedAt(new Date());
      } else {
        setServerError(result.error);
      }
    });
  }

  return (
    <FormProvider {...form}>
      <div className="rounded-lg border border-border bg-card">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold text-foreground">Шалгуурын жин</h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Нийлмэл үнэлгээний хоёр эх сурвалжийн жин. Нийт 100% байх ёстой.
          </p>
        </div>

        <form onSubmit={form.handleSubmit(onSubmit)}>
          <div className="divide-y divide-border">
            {ordered.map((crit, idx) => {
              const fieldErr =
                form.formState.errors.weights?.[idx]?.weight?.message;
              return (
                <div
                  key={crit.key}
                  className="flex items-center gap-4 px-5 py-3"
                >
                  <input
                    type="hidden"
                    {...form.register(`weights.${idx}.key`)}
                  />
                  <span className="flex-1 text-sm text-foreground">
                    {crit.label}
                  </span>
                  <div className="flex flex-col items-end gap-1">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min={0}
                        max={100}
                        step={0.1}
                        {...form.register(`weights.${idx}.weight`)}
                        className={cn(inputClass, "w-24 text-center")}
                      />
                      <span className="w-4 text-sm text-muted-foreground">%</span>
                    </div>
                    {fieldErr && <FormError message={fieldErr} />}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Live total + actions */}
          <div className="flex items-center justify-between border-t border-border px-5 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm text-muted-foreground">Нийт:</span>
              <span
                className={cn(
                  "text-sm font-semibold",
                  totalOk
                    ? "text-[hsl(142_72%_35%)] dark:text-[hsl(142_60%_55%)]"
                    : "text-destructive"
                )}
              >
                {total.toFixed(1)}% / 100%
              </span>
              {!totalOk && total > 0 && (
                <span className="text-xs text-muted-foreground">
                  (
                  {total > 100
                    ? `+${(total - 100).toFixed(1)}%`
                    : `-${(100 - total).toFixed(1)}%`}
                  )
                </span>
              )}
            </div>

            <div className="flex items-center gap-3">
              {savedAt && !serverError && (
                <span className="flex items-center gap-1 text-xs text-[hsl(142_72%_35%)] dark:text-[hsl(142_60%_55%)]">
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  Хадгалагдлаа
                </span>
              )}
              {serverError && (
                <span className="max-w-xs text-xs text-destructive">
                  {serverError}
                </span>
              )}
              <button
                type="submit"
                disabled={isPending || !totalOk}
                className={cn(
                  "flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors",
                  "bg-primary text-primary-foreground hover:bg-primary/90",
                  "disabled:cursor-not-allowed disabled:opacity-50"
                )}
              >
                {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Хадгалах
              </button>
            </div>
          </div>
        </form>
      </div>
    </FormProvider>
  );
}

// ── Grade Scale Form ──────────────────────────────────────────

const GRADE_ORDER = ["A", "B", "C", "D", "F"] as const;

function GradeScaleForm({ initialData }: { initialData: GradeScaleRow[] }) {
  const byGrade = Object.fromEntries(initialData.map((r) => [r.grade, r]));

  const form = useForm<GradeScaleFormValues>({
    resolver: zodResolver(
      gradeScaleFormSchema
    ) as Resolver<GradeScaleFormValues>,
    defaultValues: {
      grades: GRADE_ORDER.map((grade) => {
        const row = byGrade[grade];
        return {
          grade,
          minScore: row ? parseFloat(row.minScore) : 0,
          maxScore: row ? parseFloat(row.maxScore) : 0,
          label: row?.label ?? "",
        };
      }),
    },
  });

  const [isPending, startTransition] = useTransition();
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [saveWarnings, setSaveWarnings] = useState<string[]>([]);

  const gradeValues = form.watch("grades");

  const { overlapErrors, gapWarnings } = useMemo(() => {
    const entries = gradeValues.map((g) => ({
      grade: g.grade,
      minScore: Number(g.minScore) || 0,
      maxScore: Number(g.maxScore) || 0,
    }));
    return {
      overlapErrors: detectGradeOverlaps(entries),
      gapWarnings: detectGradeGaps(entries),
    };
  }, [gradeValues]);

  function onSubmit(data: GradeScaleFormValues) {
    if (overlapErrors.length > 0) return;
    setServerError(null);
    setSavedAt(null);
    setSaveWarnings([]);
    startTransition(async () => {
      const result = await updateGradeScale(data.grades);
      if (result.ok) {
        setSavedAt(new Date());
        setSaveWarnings(result.data.warnings);
      } else {
        setServerError(result.error);
      }
    });
  }

  return (
    <FormProvider {...form}>
      <div className="rounded-lg border border-border bg-card">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold text-foreground">
            Үсгэн үнэлгээний хүрээ
          </h2>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Нийлмэл оноог (0–100%) үсгэн үнэлгээнд хөрвүүлэх хязгаарууд.
          </p>
        </div>

        <form onSubmit={form.handleSubmit(onSubmit)}>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/30">
                  <th className="w-16 px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">
                    Үнэлгээ
                  </th>
                  <th className="w-40 px-3 py-2.5 text-center text-xs font-medium text-muted-foreground">
                    Доод (%)
                  </th>
                  <th className="w-40 px-3 py-2.5 text-center text-xs font-medium text-muted-foreground">
                    Дээд (%)
                  </th>
                  <th className="px-5 py-2.5 text-left text-xs font-medium text-muted-foreground">
                    Тайлбар
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {GRADE_ORDER.map((grade, idx) => {
                  const minErr =
                    form.formState.errors.grades?.[idx]?.minScore?.message;
                  const maxErr =
                    form.formState.errors.grades?.[idx]?.maxScore?.message;
                  return (
                    <tr key={grade}>
                      <td className="px-5 py-2.5">
                        <input
                          type="hidden"
                          {...form.register(`grades.${idx}.grade`)}
                        />
                        <span className="text-base font-bold text-foreground">
                          {grade}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.01}
                          {...form.register(`grades.${idx}.minScore`)}
                          className={cn(inputClass, "w-28 text-center")}
                        />
                        {minErr && <FormError message={minErr} />}
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="number"
                          min={0}
                          max={100}
                          step={0.01}
                          {...form.register(`grades.${idx}.maxScore`)}
                          className={cn(inputClass, "w-28 text-center")}
                        />
                        {maxErr && <FormError message={maxErr} />}
                      </td>
                      <td className="px-5 py-2.5">
                        <input
                          type="text"
                          placeholder="Нэмэлт тайлбар (заавал биш)"
                          {...form.register(`grades.${idx}.label`)}
                          className={inputClass}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Overlap errors — blocking */}
          {overlapErrors.length > 0 && (
            <div className="mx-5 mt-3 rounded-md border border-destructive/30 bg-destructive/5 px-4 py-3 space-y-1">
              {overlapErrors.map((err, i) => (
                <p key={i} className="text-sm text-destructive">
                  {err}
                </p>
              ))}
            </div>
          )}

          {/* Gap warnings — non-blocking, shown before save */}
          {gapWarnings.length > 0 && overlapErrors.length === 0 && (
            <div className="mx-5 mt-3 rounded-md border border-yellow-400/30 bg-yellow-50/30 px-4 py-3 space-y-1 dark:bg-yellow-900/10">
              {gapWarnings.map((w, i) => (
                <p
                  key={i}
                  className="text-sm text-yellow-700 dark:text-yellow-400"
                >
                  ⚠ {w}
                </p>
              ))}
            </div>
          )}

          {/* Post-save warnings */}
          {saveWarnings.length > 0 && savedAt && gapWarnings.length === 0 && (
            <div className="mx-5 mt-3 rounded-md border border-yellow-400/30 bg-yellow-50/30 px-4 py-3 space-y-1 dark:bg-yellow-900/10">
              {saveWarnings.map((w, i) => (
                <p
                  key={i}
                  className="text-sm text-yellow-700 dark:text-yellow-400"
                >
                  ⚠ {w}
                </p>
              ))}
            </div>
          )}

          <div className="flex items-center justify-end gap-3 border-t border-border px-5 py-3">
            {savedAt && !serverError && (
              <span className="flex items-center gap-1 text-xs text-[hsl(142_72%_35%)] dark:text-[hsl(142_60%_55%)]">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Хадгалагдлаа
              </span>
            )}
            {serverError && (
              <span className="max-w-xs text-xs text-destructive">
                {serverError}
              </span>
            )}
            <button
              type="submit"
              disabled={isPending || overlapErrors.length > 0}
              className={cn(
                "flex items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition-colors",
                "bg-primary text-primary-foreground hover:bg-primary/90",
                "disabled:cursor-not-allowed disabled:opacity-50"
              )}
            >
              {isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Хадгалах
            </button>
          </div>
        </form>
      </div>
    </FormProvider>
  );
}

// ── Main export ───────────────────────────────────────────────

export function EvaluationConfigClient({
  criteria,
  gradeScales,
}: {
  criteria: CriteriaRow[];
  gradeScales: GradeScaleRow[];
}) {
  if (criteria.length === 0 && gradeScales.length === 0) {
    return (
      <div className="rounded-lg border border-border bg-card px-5 py-8 text-center text-sm text-muted-foreground">
        Тохиргоо олдсонгүй. Системийн администратортай холбогдоно уу.
      </div>
    );
  }

  return (
    <div className="max-w-3xl space-y-6">
      {criteria.length > 0 && <CriteriaWeightForm initialData={criteria} />}
      {gradeScales.length > 0 && <GradeScaleForm initialData={gradeScales} />}
    </div>
  );
}
