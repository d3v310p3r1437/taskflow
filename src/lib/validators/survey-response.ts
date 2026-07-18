import { z } from "zod";
import { m } from "./messages";

// ── Survey response answer (нэг асуултын хариулт) ──────────────
// Төрлийг сервер question.type-аас шалгана. Client-ийн утгад бүрэн итгэхгүй —
// submitResponse дотор асуулт бүрийн төрлөөр дахин баталгаажуулна.

export const surveyAnswerInputSchema = z.object({
  questionId: z.string().uuid(m.uuid),
  // single/multiple → сонгосон option id-ууд (single-д 1, multiple-д 0..N)
  optionIds:  z.array(z.string().uuid(m.uuid)).default([]),
  // text → чөлөөт хариулт
  text:       z.string().max(5000, m.max(5000)).optional().or(z.literal("")),
  // likert → сонгосон утга (1..likert_points)
  likert:     z.coerce.number().int(m.integer).min(1).max(10).optional(),
});
export type SurveyAnswerInput = z.output<typeof surveyAnswerInputSchema>;

export const surveyResponseInputSchema = z.object({
  // Cap — судалгаа хэдэн зуун асуулттай байх нь ховор. Асар том массиваас сэргийлнэ.
  answers: z.array(surveyAnswerInputSchema).max(500),
});
export type SurveyResponseInput = z.output<typeof surveyResponseInputSchema>;
