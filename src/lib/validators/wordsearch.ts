import { z } from "zod";
import { m } from "./messages";
import { validateWord } from "@/lib/wordsearch/normalize";
import { WORDSEARCH_LANGUAGE } from "@/db/schema/wordsearch";

export const wordFormSchema = z.object({
  category: z.string().trim().min(1, m.required).max(100, m.max(100)),
  language: z.enum(WORDSEARCH_LANGUAGE, { message: m.enum }),
  word:     z.string().min(1, m.required).max(255, m.max(255)),
}).superRefine((val, ctx) => {
  const res = validateWord(val.word, val.language);
  if (!res.ok) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["word"], message: res.reason });
  }
});

export type WordFormInput = z.output<typeof wordFormSchema>;

export const wordFiltersSchema = z.object({
  category: z.string().max(100, m.max(100)).optional(),
  language: z.enum(WORDSEARCH_LANGUAGE, { message: m.enum }).optional(),
  isActive: z.boolean().optional(),
  search:   z.string().max(255, m.max(255)).optional(),
  page:     z.coerce.number().int(m.integer).min(1, m.minNumber(1)).default(1),
  pageSize: z.coerce.number().int(m.integer).min(1, m.minNumber(1)).max(100, m.maxNumber(100)).default(20),
});

export type WordFiltersInput = z.output<typeof wordFiltersSchema>;
