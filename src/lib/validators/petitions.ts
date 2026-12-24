import { z } from "zod";
import { m } from "./messages";
import { isValidDateStr } from "@/lib/utils/tz";
import { PETITION_CHANNELS, PETITION_DAY_MODES, PETITION_KINDS } from "@/db/schema/petitions";

export const MAX_PETITION_FILES = 5;

const id = z.string().uuid(m.uuid);
const day = z.string({ message: m.required }).min(1, m.required).refine(isValidDateStr, m.dateInvalid);
const text = (max: number) => z.string({ message: m.required }).trim().min(1, m.required).max(max, m.max(max));
const optionalText = (max: number) => z.string().trim().max(max, m.max(max)).optional().transform((v) => v || undefined);
/** "" and null from an empty select mean "not chosen". */
const optionalId = z.preprocess((v) => (v === "" || v === null ? undefined : v), id.optional());
const files = z.array(z.object({ fileUrl: z.string().min(1, m.required), fileName: z.string().min(1, m.required).max(255, m.max(255)) }))
  .max(MAX_PETITION_FILES, `Хамгийн ихдээ ${MAX_PETITION_FILES} файл хавсаргана.`).default([]);
/** A number field where "" is an error, not 0. */
const whole = (min: number, max: number) => z.preprocess((v) => (v === "" || v === null ? undefined : v),
  z.coerce.number({ message: m.number }).int(m.number).min(min, m.minNumber(min)).max(max, m.maxNumber(max)));

const info = {
  kind: z.enum(PETITION_KINDS, { message: m.enum }),
  channel: z.enum(PETITION_CHANNELS, { message: m.enum }),
  topicId: optionalId,
  subject: text(300),
  body: text(10000),
  citizenName: optionalText(200),
  citizenPhone: optionalText(50),
  citizenAddress: optionalText(500),
  subjectUserId: optionalId,
};

export const registerPetitionSchema = z.object({
  ...info,
  receivedAt: day,
  // Only used while the organization has no deadline setting
  dueDate: z.preprocess((v) => (v === "" || v === null ? undefined : v), day.optional()),
  attachments: files,
});
export type RegisterPetitionInput = z.output<typeof registerPetitionSchema>;

export const editPetitionSchema = z.object({ id, ...info });
export type EditPetitionInput = z.output<typeof editPetitionSchema>;

export const assignPetitionSchema = z.object({ id, orgUnitId: optionalId, assigneeId: optionalId, note: optionalText(500) })
  .superRefine((v, ctx) => {
    if (!v.orgUnitId && !v.assigneeId) ctx.addIssue({ code: "custom", path: ["assigneeId"], message: "Нэгж эсвэл хариуцагч сонгоно уу." });
  });
export const petitionIdSchema = z.object({ id });
export const petitionReasonSchema = z.object({ id, reason: text(500) });
export const petitionDueSchema = z.object({ id, dueDate: day, reason: text(500) });
export const answerPetitionSchema = z.object({ id, answer: text(10000), attachments: files });

export const petitionSettingsSchema = z.object({
  dueDays: whole(1, 365),
  dayMode: z.enum(PETITION_DAY_MODES, { message: m.enum }),
  warnDays: whole(0, 30),
});
export type PetitionSettingsInput = z.output<typeof petitionSettingsSchema>;
export const petitionTopicSchema = z.object({ id: optionalId, name: text(150), isActive: z.boolean().default(true) });
export type PetitionTopicInput = z.output<typeof petitionTopicSchema>;
