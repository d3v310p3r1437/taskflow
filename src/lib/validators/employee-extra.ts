import { z } from "zod";
import { m } from "./messages";
import {
  FAMILY_CATEGORIES,
  FAMILY_RELATION_TYPES,
  AWARD_TYPES,
  LEGAL_RECORD_TYPES,
  WORK_TYPES,
} from "@/db/schema/employee-extra";

const REGISTER_NO_REGEX = /^[А-ЯӨҮ]{2}[0-9]{8}$/;

const optStr = (max: number) =>
  z.string().max(max, m.max(max)).optional().or(z.literal("")).transform(v => v || undefined);

// FormData/JS-ээс "true"/"false" мөр эсвэл жинхэнэ boolean хоёуланг хүлээж авна. Байхгүй → false.
const boolFromForm = z.preprocess(
  (v) => v === true || v === "true" || v === "1",
  z.boolean(),
);

const optDate = z
  .string()
  .optional()
  .or(z.literal(""))
  .transform(v => v || undefined);

const optYear = z.coerce
  .number()
  .int()
  .min(1900, "1900-аас их байх ёстой")
  .max(2100, "2100-аас бага байх ёстой")
  .optional()
  .or(z.literal(""))
  .transform(v => (v === "" || v === undefined ? undefined : Number(v)));

// ── Family ────────────────────────────────────────────────────
export const familySchema = z.object({
  id:           z.string().uuid().optional(),
  category:     z.enum(FAMILY_CATEGORIES, { error: m.required }),
  relationType: z.enum(FAMILY_RELATION_TYPES, { error: m.required }),
  name:         z.string().min(1, m.required).max(200, m.max(200)),
  birthYear:    optYear,
  birthPlace:   optStr(200),
  occupation:   optStr(300),
});
export type FamilyFormValues = z.output<typeof familySchema>;

// ── Military ──────────────────────────────────────────────────
export const militarySchema = z.object({
  served:       z.boolean().default(false),
  militaryIdNo: optStr(100),
  serviceType:  z.string().max(1000, m.max(1000)).optional().or(z.literal("")).transform(v => v || undefined),
});
export type MilitaryFormValues = z.output<typeof militarySchema>;

// ── Award ─────────────────────────────────────────────────────
export const awardSchema = z.object({
  id:           z.string().uuid().optional(),
  awardType:    z.enum(AWARD_TYPES, { error: m.required }),
  awardName:    z.string().min(1, m.required).max(300, m.max(300)),
  orderNo:      optStr(100),
  awardedDate:  optDate,
  awardFileUrl: optStr(500),
});
export type AwardFormValues = z.output<typeof awardSchema>;

// ── Legal record ──────────────────────────────────────────────
export const legalRecordSchema = z.object({
  id:          z.string().uuid().optional(),
  recordType:  z.enum(LEGAL_RECORD_TYPES, { error: m.required }),
  description: z.string().min(1, m.required).max(2000, m.max(2000)),
  recordDate:  optDate,
  resolution:  z.string().max(2000, m.max(2000)).optional().or(z.literal("")).transform(v => v || undefined),
});
export type LegalRecordFormValues = z.output<typeof legalRecordSchema>;

// ── Work / publication ────────────────────────────────────────
export const workSchema = z.object({
  id:            z.string().uuid().optional(),
  workTitle:     z.string().min(1, m.required).max(500, m.max(500)),
  workType:      z.enum(WORK_TYPES, { error: m.required }),
  publishedDate: optDate,
  description:   z.string().max(2000, m.max(2000)).optional().or(z.literal("")).transform(v => v || undefined),
});
export type WorkFormValues = z.output<typeof workSchema>;

// ── Disability record (Хөдөлмөрийн чадвар алдалт) ─────────────
// endDate хоосон = тодорхойгүй хугацаа. percentage 1-100 (заавал биш).
const optPercentage = z.coerce
  .number()
  .int(m.integer)
  .min(1, "1-100 хооронд байх ёстой")
  .max(100, "1-100 хооронд байх ёстой")
  .optional()
  .or(z.literal(""))
  .transform(v => (v === "" || v === undefined ? undefined : Number(v)));

export const disabilityRecordSchema = z.object({
  id:             z.string().uuid().optional(),
  startDate:      z.string().min(1, m.required),
  endDate:        optDate,
  percentage:     optPercentage,
  documentNumber: optStr(100),
  diseaseName:    optStr(300),
  diseaseCode:    optStr(100),
}).superRefine((d, ctx) => {
  if (d.endDate && d.endDate < d.startDate) {
    ctx.addIssue({ code: "custom", path: ["endDate"], message: "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй." });
  }
});
export type DisabilityRecordFormValues = z.output<typeof disabilityRecordSchema>;

// ── Children ──────────────────────────────────────────────────
// Монгол: register-ээс огноо/хүйс. Гадаад: register хоосон, огноо/хүйс заавал.
export const childrenSchema = z.object({
  id:                    z.string().uuid().optional(),
  lastName:              z.string().min(1, m.required).max(100, m.max(100)),
  firstName:             z.string().min(1, m.required).max(100, m.max(100)),
  registrationNo:        optStr(10),
  isForeign:             boolFromForm,
  foreignDocumentNumber: optStr(50),
  birthDate:             optDate,
  gender:                z.enum(["male", "female"]).optional(),
}).superRefine((d, ctx) => {
  if (d.isForeign) {
    if (!d.birthDate) ctx.addIssue({ code: "custom", path: ["birthDate"], message: m.required });
    if (!d.gender)    ctx.addIssue({ code: "custom", path: ["gender"],    message: m.required });
  } else {
    // Монгол: register заавал + формат (эндээс төрсөн огноо/хүйс тодорхойлно)
    if (!d.registrationNo) {
      ctx.addIssue({ code: "custom", path: ["registrationNo"], message: m.required });
    } else if (!REGISTER_NO_REGEX.test(d.registrationNo)) {
      ctx.addIssue({ code: "custom", path: ["registrationNo"], message: m.registerNo });
    }
  }
});
export type ChildrenFormValues = z.output<typeof childrenSchema>;
