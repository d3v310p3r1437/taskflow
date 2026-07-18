import { z } from "zod";
import { REVIEW_SCORE_MIN, REVIEW_SCORE_MAX } from "@/db/schema/review360";
import { m } from "./messages";

// 360° санал өгөх — ур чадвар бүрийн оноо (1–5) + 2 нээлттэй текст.
// answers-ийн бүрэн эсэх (бүх идэвхтэй ур чадварт оноо) шалгалтыг СЕРВЕР дээр
// competency жагсаалттай тулгаж хийнэ (энд зөвхөн бие даасан мөрийн хүчинтэй байдал).

export const reviewAnswerInputSchema = z.object({
  competencyId: z.string().uuid(m.uuid),
  score: z.coerce
    .number()
    .int(m.integer)
    .min(REVIEW_SCORE_MIN, m.minNumber(REVIEW_SCORE_MIN))
    .max(REVIEW_SCORE_MAX, m.maxNumber(REVIEW_SCORE_MAX)),
});

export const reviewSubmitSchema = z.object({
  answers: z.array(reviewAnswerInputSchema).min(1, m.minItems(1)),
  strengths: z.string().max(2000, m.max(2000)).optional(),
  improvements: z.string().max(2000, m.max(2000)).optional(),
});

export type ReviewAnswerInput = z.output<typeof reviewAnswerInputSchema>;
export type ReviewSubmitInput = z.output<typeof reviewSubmitSchema>;
