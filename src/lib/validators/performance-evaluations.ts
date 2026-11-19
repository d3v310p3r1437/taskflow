import { z } from "zod";
import { m } from "./messages";
import { PERF_EVAL_PERIOD_TYPE } from "@/db/schema/performance-evaluations";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Огнооны формат буруу (yyyy-MM-dd).");

export const initiateEvaluationSchema = z
  .object({
    employeeId:  z.string().uuid(m.required),
    periodType:  z.enum(PERF_EVAL_PERIOD_TYPE, { message: m.enum }),
    periodStart: isoDate,
    periodEnd:   isoDate,
  })
  .refine(
    (d) => d.periodStart <= d.periodEnd,
    { message: "Эхлэх огноо дуусах огнооноос өмнө байх ёстой.", path: ["periodStart"] },
  );

export type InitiateEvaluationInput = z.output<typeof initiateEvaluationSchema>;

export const selfEvaluationSchema = z.object({
  score:   z.coerce.number().int().min(0, "0–100 байх ёстой.").max(100, "0–100 байх ёстой."),
  comment: z.string().max(1000, "1000 тэмдэгтээс хэтрэхгүй.").optional(),
});
export type SelfEvaluationInput = z.output<typeof selfEvaluationSchema>;

export const finalizeEvaluationSchema = z.object({
  score:   z.coerce.number().int().min(0, "0–100 байх ёстой.").max(100, "0–100 байх ёстой."),
  comment: z.string().max(1000, "1000 тэмдэгтээс хэтрэхгүй.").optional(),
});
export type FinalizeEvaluationInput = z.output<typeof finalizeEvaluationSchema>;

/** EVAL-002 / Q-07: reopening a completed evaluation needs a reason (audit). */
export const reopenEvaluationSchema = z.object({
  reason: z.string().trim().min(1, m.required).max(1000, m.max(1000)),
});
export type ReopenEvaluationInput = z.output<typeof reopenEvaluationSchema>;

/** Cancelling an unfinished evaluation needs a reason (audit). */
export const cancelEvaluationSchema = z.object({
  reason: z.string().trim().min(1, m.required).max(1000, m.max(1000)),
});
export type CancelEvaluationInput = z.output<typeof cancelEvaluationSchema>;
