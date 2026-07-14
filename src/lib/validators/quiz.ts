import { z } from "zod";
import { m } from "./messages";
import { QUIZ_DIFFICULTY } from "@/db/schema/quiz";

// ── Category ───────────────────────────────────────────────────

export const categoryFormSchema = z.object({
  name:        z.string().min(1, m.required).max(255, m.max(255)),
  description: z.string().max(1000, m.max(1000)).optional().or(z.literal("")),
});
export type CategoryFormInput = z.output<typeof categoryFormSchema>;

// ── Answer row inside question form ───────────────────────────

export const answerSchema = z.object({
  text:      z.string().min(1, m.required),
  imageUrl:  z.string().max(500).optional().or(z.literal("")),
  isCorrect: z.boolean(),
});

// ── Question ───────────────────────────────────────────────────

export const questionFormSchema = z.object({
  categoryId:  z.string().uuid(m.uuid),
  text:        z.string().min(1, m.required),
  imageUrl:    z.string().max(500).optional().or(z.literal("")),
  difficulty:  z.enum(QUIZ_DIFFICULTY, { message: m.enum }),
  explanation: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  answers:     z.array(answerSchema)
    .min(2, "Хамгийн багадаа 2 хариулт оруулна уу.")
    .max(6, "Хамгийн ихдээ 6 хариулт оруулна уу."),
}).superRefine((val, ctx) => {
  const correctCount = val.answers.filter((a) => a.isCorrect).length;
  if (correctCount !== 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["answers"],
      message: "Яг нэг зөв хариулт сонгоно уу.",
    });
  }
});

export type QuestionFormInput = z.output<typeof questionFormSchema>;
