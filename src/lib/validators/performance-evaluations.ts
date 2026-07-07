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
