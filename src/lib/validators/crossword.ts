import { z } from "zod";
import { m } from "./messages";
import { validateAnswer } from "@/lib/crossword/normalize";
import { QUIZ_AUDIENCE_TYPE } from "@/db/schema/quiz";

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
  title:        z.string().min(1, m.required).max(255, m.max(255)),
  gridRows:     z.coerce.number().int(m.integer).min(5, m.minNumber(5)).max(30, m.maxNumber(30)),
  gridCols:     z.coerce.number().int(m.integer).min(5, m.minNumber(5)).max(30, m.maxNumber(30)),
  audienceType: z.enum(QUIZ_AUDIENCE_TYPE, { message: m.enum }).default("all"),
  targetIds:    z.array(z.string().uuid(m.uuid)).max(2000, m.max(2000)).default([]),
  // Бүртгэлийн хугацаа — заавал биш (nullable DB баганатай нийцнэ). Хоосон "" ирвэл
  // undefined-тэй адилхан "сонгоогүй" гэж үзнэ (datetime-local input бөглөгдөөгүй
  // үед "" ирнэ). Бөглөсөн бол зөв огноо мөн эсэхийг шалгана (Invalid Date-ээс сэргийлнэ).
  registrationOpensAt:  z.string().optional().refine((v) => !v || !isNaN(new Date(v).getTime()), m.dateInvalid),
  registrationClosesAt: z.string().optional().refine((v) => !v || !isNaN(new Date(v).getTime()), m.dateInvalid),
}).refine(
  (d) => d.audienceType === "all" || d.targetIds.length > 0,
  { message: "Зорилтот хүрээ сонгоно уу.", path: ["targetIds"] },
).refine(
  (d) => !d.registrationOpensAt || !d.registrationClosesAt
    || isNaN(new Date(d.registrationOpensAt).getTime()) || isNaN(new Date(d.registrationClosesAt).getTime())
    || new Date(d.registrationClosesAt) > new Date(d.registrationOpensAt),
  { message: "Бүртгэл дуусах хугацаа эхлэх хугацаанаас хойш байх ёстой.", path: ["registrationClosesAt"] },
);

export type CrosswordFormInput = z.output<typeof crosswordFormSchema>;
