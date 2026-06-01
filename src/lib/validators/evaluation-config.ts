import { z } from "zod";
import { m } from "./messages";

// ── Criteria weights ──────────────────────────────────────────

export const criteriaWeightRowSchema = z.object({
  key: z.enum(["plan_fulfillment", "director_tasks"], { message: m.enum }),
  weight: z.coerce
    .number({ message: m.number })
    .min(0, m.minNumber(0))
    .max(100, m.maxNumber(100)),
});

export const criteriaWeightFormSchema = z.object({
  weights: z.array(criteriaWeightRowSchema).length(2),
});

export type CriteriaWeightFormValues = z.output<typeof criteriaWeightFormSchema>;

// ── Grade scale ───────────────────────────────────────────────

export const gradeRowSchema = z
  .object({
    grade: z.enum(["A", "B", "C", "D", "F"], { message: m.enum }),
    minScore: z.coerce
      .number({ message: m.number })
      .min(0, m.minNumber(0))
      .max(100, m.maxNumber(100)),
    maxScore: z.coerce
      .number({ message: m.number })
      .min(0, m.minNumber(0))
      .max(100, m.maxNumber(100)),
    label: z.string().max(50, m.max(50)).optional().or(z.literal("")),
  })
  .refine((d) => d.minScore < d.maxScore, {
    message: "Доод хязгаар дээд хязгаараас бага байх ёстой.",
    path: ["maxScore"],
  });

export const gradeScaleFormSchema = z.object({
  grades: z.array(gradeRowSchema).length(5),
});

export type GradeScaleFormValues = z.output<typeof gradeScaleFormSchema>;

// ── Cross-grade checks (used on both client and server) ───────

export type GradeEntry = { grade: string; minScore: number; maxScore: number };

export function detectGradeOverlaps(grades: GradeEntry[]): string[] {
  const sorted = [...grades].sort((a, b) => a.minScore - b.minScore);
  const errors: string[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (curr.maxScore >= next.minScore) {
      errors.push(
        `${curr.grade} болон ${next.grade} үнэлгээнүүд давхцаж байна (${curr.grade} дээд: ${curr.maxScore} ≥ ${next.grade} доод: ${next.minScore}).`
      );
    }
  }
  return errors;
}

export function detectGradeGaps(grades: GradeEntry[]): string[] {
  const sorted = [...grades].sort((a, b) => a.minScore - b.minScore);
  const warnings: string[] = [];
  for (let i = 0; i < sorted.length - 1; i++) {
    const curr = sorted[i];
    const next = sorted[i + 1];
    if (curr.maxScore + 1 < next.minScore) {
      warnings.push(
        `${curr.grade} болон ${next.grade} хооронд ${curr.maxScore + 1}–${next.minScore - 1} оноо ямар ч үнэлгээнд хамаарахгүй байна.`
      );
    }
  }
  return warnings;
}
