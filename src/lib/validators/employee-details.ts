import { z } from "zod";
import { m } from "./messages";
import {
  EDUCATION_LEVELS,
  COMPETENCY_KEYS,
  LANGUAGE_LEVELS,
} from "@/db/schema/employee-details";

const optStr = (max: number) =>
  z.string().max(max, m.max(max)).optional().or(z.literal("")).transform(v => v || undefined);

const optYear = z.coerce
  .number()
  .int()
  .min(1950, "1950-аас их байх ёстой")
  .max(2100, "2100-аас бага байх ёстой")
  .optional()
  .or(z.literal(""))
  .transform(v => (v === "" || v === undefined ? undefined : Number(v)));

// ── Education ─────────────────────────────────────────────────
export const educationSchema = z.object({
  id:              z.string().uuid().optional(),
  level:           z.enum(EDUCATION_LEVELS).optional().or(z.literal("")).transform(v => v || undefined),
  country:         optStr(100),
  schoolName:      z.string().min(1, m.required).max(200, m.max(200)),
  major:           optStr(200),
  enrolledYear:    optYear,
  graduatedYear:   optYear,
  diplomaNo:       optStr(100),
  hasScholarship:  z.boolean().optional().default(false),
  scholarshipType: optStr(200),
  thesisTopic:     optStr(500),
  diplomaFileUrl:  optStr(500),
});

export type EducationFormValues = z.output<typeof educationSchema>;

// ── Training ──────────────────────────────────────────────────
export const trainingSchema = z.object({
  id:                 z.string().uuid().optional(),
  trainingName:       z.string().min(1, m.required).max(300, m.max(300)),
  institution:        optStr(200),
  year:               optYear,
  duration:           optStr(100),
  certificateNo:      optStr(100),
  hasScholarship:     z.boolean().optional().default(false),
  scholarshipType:    optStr(200),
  certificateFileUrl: optStr(500),
});

export type TrainingFormValues = z.output<typeof trainingSchema>;

// ── Competency (upsert by key) ────────────────────────────────
export const competencySchema = z.object({
  competencyKey: z.enum(COMPETENCY_KEYS),
  score:         z.coerce.number().int().min(1, "1-ээс их байх ёстой").max(4, "4-өөс бага байх ёстой"),
  assessedDate:  z.string().optional().or(z.literal("")).transform(v => v || undefined),
});

export type CompetencyFormValues = z.output<typeof competencySchema>;

// ── Language ──────────────────────────────────────────────────
const optLevel = z
  .enum(LANGUAGE_LEVELS)
  .optional()
  .or(z.literal(""))
  .transform(v => (v === "" || v === undefined ? undefined : v));

export const languageSchema = z.object({
  id:        z.string().uuid().optional(),
  language:  z.string().min(1, m.required).max(100, m.max(100)),
  listening: optLevel,
  speaking:  optLevel,
  reading:   optLevel,
  writing:   optLevel,
  examName:  optStr(200),
  examScore: optStr(100),
  examDate:  z.string().optional().or(z.literal("")).transform(v => v || undefined),
});

export type LanguageFormValues = z.output<typeof languageSchema>;
