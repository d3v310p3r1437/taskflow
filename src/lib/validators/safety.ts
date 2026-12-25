import { z } from "zod";
import { m } from "./messages";
import { isValidDateStr } from "@/lib/utils/tz";
import { HSE_INJURY_DEGREES, HSE_KINDS, HSE_SEVERITIES } from "@/db/schema/safety";

export const MAX_SAFETY_PHOTOS = 5;

const id = z.string().uuid(m.uuid);
const day = z.string({ message: m.required }).min(1, m.required).refine(isValidDateStr, m.dateInvalid);
const text = (max: number) => z.string({ message: m.required }).trim().min(1, m.required).max(max, m.max(max));
const optionalText = (max: number) => z.string().trim().max(max, m.max(max)).optional().transform((v) => v || undefined);
/** "" and null from an empty select mean "not chosen". */
const optionalId = z.preprocess((v) => (v === "" || v === null ? undefined : v), id.optional());
const photos = z.array(z.object({ fileUrl: z.string().min(1, m.required), fileName: z.string().min(1, m.required).max(255, m.max(255)) }))
  .max(MAX_SAFETY_PHOTOS, `Хамгийн ихдээ ${MAX_SAFETY_PHOTOS} зураг хавсаргана.`).default([]);

export const createSafetyReportSchema = z.object({
  kind: z.enum(HSE_KINDS, { message: m.enum }),
  severity: z.enum(HSE_SEVERITIES, { message: m.enum }),
  orgUnitId: optionalId,
  location: text(300),
  occurredOn: day,
  occurredTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Цаг буруу байна.").or(z.literal("")).optional().transform((v) => v || undefined),
  description: text(5000),
  hideReporter: z.boolean().default(false),
  photos,
});
export type CreateSafetyReportInput = z.output<typeof createSafetyReportSchema>;

export const assessSafetyReportSchema = z.object({
  id, kind: z.enum(HSE_KINDS, { message: m.enum }), severity: z.enum(HSE_SEVERITIES, { message: m.enum }), orgUnitId: optionalId, investigatorId: optionalId,
});
export const safetyIdSchema = z.object({ id });
export const safetyFindingsSchema = z.object({ id, findings: text(10000) });
export const safetyReasonSchema = z.object({ id, reason: text(500) });

export const addInjurySchema = z.object({
  id,
  userId: optionalId,
  personName: optionalText(200),
  degree: z.enum(HSE_INJURY_DEGREES, { message: m.enum }),
  description: text(2000),
  lostDays: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number({ message: m.number }).int(m.number).min(0, m.minNumber(0)).max(3650, m.maxNumber(3650))),
}).superRefine((v, ctx) => {
  if (!v.userId === !v.personName) ctx.addIssue({ code: "custom", path: ["personName"], message: "Ажилтан сонгох эсвэл нэр бичихийн аль нэгийг бөглөнө үү." });
});
export const removeInjurySchema = z.object({ id, injuryId: id });

export const addSafetyActionSchema = z.object({ id, title: text(500), assigneeId: id, dueDate: day });
export const changeSafetyActionSchema = z.object({ actionId: id, title: text(500), assigneeId: id, dueDate: day });
export const safetyActionIdSchema = z.object({ actionId: id });
export const safetyActionReasonSchema = z.object({ actionId: id, reason: text(500) });
export const finishSafetyActionSchema = z.object({ actionId: id, note: text(2000), photos });
