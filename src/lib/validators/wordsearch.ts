import { z } from "zod";
import { m } from "./messages";
import { validateWord } from "@/lib/wordsearch/normalize";
import {
  COLLECT_LIMIT_FLOOR, COLLECT_LIMIT_CEIL, COLLECT_MIN_PER_USER, COLLECT_MAX_PER_USER,
} from "@/lib/wordsearch/collect";
import { WORDSEARCH_LANGUAGE, WORDSEARCH_AUDIENCE_TYPE, WORDSEARCH_MODE, WORDSEARCH_WORD_SOURCE } from "@/db/schema/wordsearch";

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

// ── wordsearch_puzzles (Үе 2 — grid generation, Үе 3 — бүртгэлийн хугацаа) ─────
export const puzzleFormSchema = z.object({
  title:     z.string().trim().min(1, m.required).max(255, m.max(255)),
  gridRows:  z.coerce.number().int(m.integer).min(5, m.minNumber(5)).max(30, m.maxNumber(30)),
  gridCols:  z.coerce.number().int(m.integer).min(5, m.minNumber(5)).max(30, m.maxNumber(30)),
  language:  z.enum(WORDSEARCH_LANGUAGE, { message: m.enum }),
  // RM-08: set once at create; not editable afterwards.
  mode:      z.enum(WORDSEARCH_MODE, { message: m.enum }).default("classic"),
  // RM-10: "collect" — participants submit the words first; the grid is generated when the admin
  // closes the collection (categories/wordCount are then ignored).
  wordSource: z.enum(WORDSEARCH_WORD_SOURCE, { message: m.enum }).default("bank"),
  collectionClosesAt: z.string().optional().refine((v) => !v || !isNaN(new Date(v).getTime()), m.dateInvalid),
  // RM-10b: words each participant sends (collect source only) — min required, max allowed.
  collectMinWords: z.coerce.number().int(m.integer)
    .min(COLLECT_LIMIT_FLOOR, m.minNumber(COLLECT_LIMIT_FLOOR)).max(COLLECT_LIMIT_CEIL, m.maxNumber(COLLECT_LIMIT_CEIL))
    .default(COLLECT_MIN_PER_USER),
  collectMaxWords: z.coerce.number().int(m.integer)
    .min(COLLECT_LIMIT_FLOOR, m.minNumber(COLLECT_LIMIT_FLOOR)).max(COLLECT_LIMIT_CEIL, m.maxNumber(COLLECT_LIMIT_CEIL))
    .default(COLLECT_MAX_PER_USER),
  // Хоосон массив = "Бүх ангилал" (идэвхтэй бүх үгээс хэлээр нь шүүж санамсаргүй сонгоно).
  // Checkbox жагсаалт тул олон ангилал зэрэг сонгож болно.
  categories: z.array(z.string().max(100, m.max(100))).max(200, m.max(200)).default([]),
  wordCount: z.coerce.number().int(m.integer).min(3, m.minNumber(3)).max(100, m.maxNumber(100)),
  // Бүртгэлийн хугацаа — заавал биш (crosswordFormSchema-тай ижил дүрэм). Хоосон "" ирвэл
  // "сонгоогүй" гэж үзнэ (datetime-local input бөглөгдөөгүй үед "" ирнэ).
  registrationOpensAt:  z.string().optional().refine((v) => !v || !isNaN(new Date(v).getTime()), m.dateInvalid),
  registrationClosesAt: z.string().optional().refine((v) => !v || !isNaN(new Date(v).getTime()), m.dateInvalid),
  // Үүсгэгч админ ЭНЭ тэмцээнд өөрөө оролцох эсэх — анхны утга оролцохоор (checked).
  joinAsParticipant: z.boolean().default(true),
  // Оролцогчийн зорилт (targeting) — crosswordFormSchema-тай ижил дүрэм.
  audienceType: z.enum(WORDSEARCH_AUDIENCE_TYPE, { message: m.enum }).default("all"),
  targetIds: z.array(z.string().uuid(m.uuid)).max(2000, "Хамгийн ихдээ 2000 сонголт хийнэ үү.").default([]),
}).refine(
  (d) => d.wordSource !== "collect" || d.collectMinWords <= d.collectMaxWords,
  { message: "Дээд тоо доод тооноос багагүй байна.", path: ["collectMaxWords"] },
).refine(
  (d) => d.audienceType === "all" || d.targetIds.length > 0,
  { message: "Зорилтот хүрээ сонгоно уу.", path: ["targetIds"] },
).refine(
  (d) => !d.registrationOpensAt || !d.registrationClosesAt
    || isNaN(new Date(d.registrationOpensAt).getTime()) || isNaN(new Date(d.registrationClosesAt).getTime())
    || new Date(d.registrationClosesAt) > new Date(d.registrationOpensAt),
  { message: "Бүртгэл дуусах хугацаа эхлэх хугацаанаас хойш байх ёстой.", path: ["registrationClosesAt"] },
);

export type PuzzleFormInput = z.output<typeof puzzleFormSchema>;
