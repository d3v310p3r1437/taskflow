import { z } from "zod";
import { m } from "./messages";

export const evaluationFormSchema = z.object({
  score: z.coerce
    .number({ message: m.number })
    .min(0, m.minNumber(0))
    .max(9999999, m.maxNumber(9999999)),
  maxScore: z.coerce
    .number({ message: m.number })
    .min(0.01, "Хамгийн их оноо 0-ээс их байх ёстой.")
    .max(9999999, m.maxNumber(9999999)),
  comment: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
}).refine((d) => d.score <= d.maxScore, {
  message: "Оноо хамгийн их оноогоос хэтэрч болохгүй.",
  path: ["score"],
});

export type EvaluationFormValues = z.output<typeof evaluationFormSchema>;
