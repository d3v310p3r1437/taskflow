import { z } from "zod";
import { m } from "./messages";

export const contactAddressSchema = z.object({
  phone2:                   z.string().max(20, m.max(20)).optional(),
  emergencyContactName:     z.string().max(100, m.max(100)).optional(),
  emergencyContactRelation: z.string().max(100, m.max(100)).optional(),
  emergencyContactPhone:    z.string().max(20, m.max(20)).optional(),
  permanentAddress:         z.string().max(500, m.max(500)).optional(),
  temporaryAddress:         z.string().max(500, m.max(500)).optional(),
});

export type ContactAddressPayload = z.output<typeof contactAddressSchema>;

// ── Per-entity payload schemas ────────────────────────────────

export const languagePayloadSchema = z.object({
  language:  z.string().min(1, m.required),
  listening: z.string().nullable().optional(),
  speaking:  z.string().nullable().optional(),
  reading:   z.string().nullable().optional(),
  writing:   z.string().nullable().optional(),
  examName:  z.string().nullable().optional(),
  examScore: z.string().nullable().optional(),
  examDate:  z.string().nullable().optional(),
});

export const familyPayloadSchema = z.object({
  category:     z.string().min(1, m.required),
  relationType: z.string().min(1, m.required),
  name:         z.string().min(1, m.required),
  birthYear:    z.string().nullable().optional(),
  birthPlace:   z.string().nullable().optional(),
  occupation:   z.string().nullable().optional(),
});

export const militaryPayloadSchema = z.object({
  // form may send boolean or string "true"/"false" — normalise to string for storage
  served: z.preprocess(
    (v) => (typeof v === "boolean" ? String(v) : v),
    z.enum(["true", "false"], { error: m.enum })
  ),
  militaryIdNo: z.string().nullable().optional(),
  serviceType:  z.string().nullable().optional(),
});

export const awardPayloadSchema = z.object({
  awardType:    z.string().min(1, m.required),
  awardName:    z.string().min(1, m.required),
  orderNo:      z.string().nullable().optional(),
  awardedDate:  z.string().nullable().optional(),
  awardFileUrl: z.string().nullable().optional(),
});

export const workPayloadSchema = z.object({
  workTitle:     z.string().min(1, m.required),
  workType:      z.string().min(1, m.required),
  publishedDate: z.string().nullable().optional(),
  description:   z.string().nullable().optional(),
});

export const childrenPayloadSchema = z.object({
  lastName:       z.string().min(1, m.required),
  firstName:      z.string().min(1, m.required),
  registrationNo: z.string().nullable().optional(),
  birthDate:      z.string().nullable().optional(),
  gender:         z.string().nullable().optional(),
});

const PAYLOAD_SCHEMAS = {
  language: languagePayloadSchema,
  family:   familyPayloadSchema,
  military: militaryPayloadSchema,
  award:    awardPayloadSchema,
  work:     workPayloadSchema,
  children: childrenPayloadSchema,
} as const;

export function getEntityPayloadSchema(entityType: string) {
  return PAYLOAD_SCHEMAS[entityType as keyof typeof PAYLOAD_SCHEMAS] ?? null;
}
