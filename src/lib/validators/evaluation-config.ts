import { z } from "zod";
import { m } from "./messages";
import { EVAL_CRITERIA_KEYS, GRADE_LETTERS } from "@/db/schema/evaluation-config";
import { gradeScaleProblems, weightsProblem } from "@/lib/evaluations/composite";

// Whole percents: the column is numeric(5,2) and the UI steps by 1 — no rounding drift in the sum.
const pct = z.coerce.number({ message: m.number }).int(m.integer).min(0, m.minNumber(0)).max(100, m.maxNumber(100));
const intPct = pct;

/** RM-01b: weights (sum = 100) + A–F bands (no overlaps; gaps are only warnings, shown in the UI). */
export const evaluationConfigSchema = z.object({
  weights: z.object(Object.fromEntries(EVAL_CRITERIA_KEYS.map((k) => [k, pct])) as Record<(typeof EVAL_CRITERIA_KEYS)[number], typeof pct>),
  grades: z.array(z.object({ grade: z.enum(GRADE_LETTERS, { message: m.enum }), min: intPct, max: intPct }))
    .length(GRADE_LETTERS.length, "Бүх үнэлгээний босгыг оруулна уу."),
}).superRefine((v, ctx) => {
  const w = weightsProblem(v.weights);
  if (w) ctx.addIssue({ code: "custom", path: ["weights"], message: w });
  if (new Set(v.grades.map((g) => g.grade)).size !== v.grades.length) ctx.addIssue({ code: "custom", path: ["grades"], message: "Үнэлгээ давхардсан байна." });
  const { errors } = gradeScaleProblems(v.grades);
  if (errors.length) ctx.addIssue({ code: "custom", path: ["grades"], message: errors.join(" ") });
});
export type EvaluationConfigInput = z.output<typeof evaluationConfigSchema>;
