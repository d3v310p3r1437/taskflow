import { z } from "zod";
import { m } from "./messages";
import { validateAnswer } from "@/lib/crossword/normalize";

export const questionFormSchema = z.object({
  categoryId: z.string().uuid(m.uuid).optional().or(z.literal("")),
  question:   z.string().min(1, m.required).max(2000, m.max(2000)),
  answer:     z.string().min(1, m.required).max(255, m.max(255)),
}).superRefine((val, ctx) => {
  const res = validateAnswer(val.answer);
  if (!res.ok) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["answer"], message: res.reason });
  }
});

export type QuestionFormInput = z.output<typeof questionFormSchema>;

export const crosswordFormSchema = z.object({
  title:    z.string().min(1, m.required).max(255, m.max(255)),
  gridRows: z.coerce.number().int(m.integer).min(5, m.minNumber(5)).max(30, m.maxNumber(30)),
  gridCols: z.coerce.number().int(m.integer).min(5, m.minNumber(5)).max(30, m.maxNumber(30)),
});

export type CrosswordFormInput = z.output<typeof crosswordFormSchema>;
