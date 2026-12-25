import { z } from "zod";
import { m } from "./messages";
import { isValidDateStr } from "@/lib/utils/tz";
import { HSE_ANSWERS } from "@/db/schema/safety-inspections";

export const MAX_CHECKLIST_QUESTIONS = 200;
const id = z.string().uuid(m.uuid);
const day = z.string({ message: m.required }).min(1, m.required).refine(isValidDateStr, m.dateInvalid);
const text = (max: number) => z.string({ message: m.required }).trim().min(1, m.required).max(max, m.max(max));
const optionalId = z.preprocess((v) => (v === "" || v === null ? undefined : v), id.optional());

/** Empty rows of the editor are dropped, and a section left without questions with them. */
const sections = z.array(z.object({
  title: z.string().trim().max(200, m.max(200)).default(""),
  questions: z.array(z.string().trim().max(400, m.max(400))).max(MAX_CHECKLIST_QUESTIONS, `Хамгийн ихдээ ${MAX_CHECKLIST_QUESTIONS} асуулт оруулна.`),
})).max(50, "Хамгийн ихдээ 50 хэсэг оруулна.")
  .transform((all) => all.map((s) => ({ ...s, questions: s.questions.filter(Boolean) })).filter((s) => s.questions.length > 0))
  .refine((all) => all.length > 0, "Дор хаяж нэг асуулт бичнэ үү.")
  .refine((all) => all.reduce((n, s) => n + s.questions.length, 0) <= MAX_CHECKLIST_QUESTIONS, `Хамгийн ихдээ ${MAX_CHECKLIST_QUESTIONS} асуулт оруулна.`);

export const checklistSchema = z.object({
  id: optionalId,
  title: text(200),
  description: z.string().trim().max(2000, m.max(2000)).optional().transform((v) => v || undefined),
  sections,
});
export type ChecklistInput = z.output<typeof checklistSchema>;
export const checklistActiveSchema = z.object({ id, isActive: z.boolean() });

export const startInspectionSchema = z.object({ checklistId: z.string({ message: m.required }).min(1, "Хяналтын хуудсаа сонгоно уу.").uuid(m.uuid), orgUnitId: optionalId, location: text(300), inspectedOn: day });
export type StartInspectionInput = z.output<typeof startInspectionSchema>;

const answer = z.object({ id, answer: z.enum(HSE_ANSWERS, { message: m.enum }).nullable(), note: z.string().trim().max(1000, m.max(1000)).nullable().transform((v) => v || null) });
export const inspectionAnswersSchema = z.object({ id, answers: z.array(answer).max(MAX_CHECKLIST_QUESTIONS, m.max(MAX_CHECKLIST_QUESTIONS)) });
export const inspectionIdSchema = z.object({ id });
export const inspectionActionSchema = z.object({ answerId: id, title: text(500), assigneeId: z.string({ message: m.required }).min(1, m.required).uuid(m.uuid), dueDate: day });
