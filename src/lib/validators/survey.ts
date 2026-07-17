import { z } from "zod";
import { m } from "./messages";
import {
  SURVEY_AUDIENCE_TYPE,
  SURVEY_QUESTION_TYPE,
  SURVEY_TARGET_TYPE,
} from "@/db/schema/survey";

// ── Target row (түүхий сонголт: unit|position|user) ────────────

export const surveyTargetRowSchema = z.object({
  type: z.enum(SURVEY_TARGET_TYPE, { message: m.enum }),
  id:   z.string().uuid(m.uuid),
});
export type SurveyTargetRowInput = z.output<typeof surveyTargetRowSchema>;

// ── Option row (single/multiple) ──────────────────────────────

export const surveyOptionRowSchema = z.object({
  text: z.string().min(1, m.required).max(500, m.max(500)),
});

// ── Question ───────────────────────────────────────────────────
// Зөв хариултгүй — оноо/тэнцэх байхгүй. Төрлөөр талбар ялгаатай.

export const surveyQuestionSchema = z.object({
  text:           z.string().min(1, m.required).max(2000, m.max(2000)),
  type:           z.enum(SURVEY_QUESTION_TYPE, { message: m.enum }),
  isRequired:     z.boolean().default(false),
  options:        z.array(surveyOptionRowSchema).default([]),
  likertPoints:   z.coerce.number().int(m.integer).min(2, m.minNumber(2)).max(10, m.maxNumber(10)).optional(),
  likertMinLabel: z.string().max(200, m.max(200)).optional().or(z.literal("")),
  likertMaxLabel: z.string().max(200, m.max(200)).optional().or(z.literal("")),
}).superRefine((val, ctx) => {
  if (val.type === "single" || val.type === "multiple") {
    if (val.options.length < 2) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["options"], message: "Хамгийн багадаа 2 сонголт оруулна уу." });
    }
  }
  if (val.type === "likert") {
    if (val.likertPoints == null) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["likertPoints"], message: "Шатны цэгийн тоог оруулна уу." });
    }
    if (!val.likertMinLabel) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["likertMinLabel"], message: m.required });
    }
    if (!val.likertMaxLabel) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, path: ["likertMaxLabel"], message: m.required });
    }
  }
});
export type SurveyQuestionInput = z.output<typeof surveyQuestionSchema>;

// ── Survey form ────────────────────────────────────────────────

export const surveyFormSchema = z.object({
  title:        z.string().min(1, m.required).max(500, m.max(500)),
  description:  z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  audienceType: z.enum(SURVEY_AUDIENCE_TYPE, { message: m.enum }),
  targets:      z.array(surveyTargetRowSchema).default([]),
  isAnonymous:  z.boolean().default(false),
  isMandatory:  z.boolean().default(false),
  // Хоосон бол хугацаагүй (үргэлж нээлттэй) — datetime-local string.
  opensAt:      z.string().optional().or(z.literal("")),
  closesAt:     z.string().optional().or(z.literal("")),
  questions:    z.array(surveyQuestionSchema).min(1, "Хамгийн багадаа 1 асуулт оруулна уу."),
}).refine(
  (d) => d.audienceType === "all" || d.targets.length > 0,
  { message: "Зорилтот хүрээ сонгоно уу.", path: ["targets"] },
).refine(
  // Хоёулаа тавьсан бол хаах хугацаа нээх хугацаанаас хойш.
  (d) => !d.opensAt || !d.closesAt || new Date(d.closesAt) > new Date(d.opensAt),
  { message: "Хаах хугацаа нээх хугацаанаас хойш байх ёстой.", path: ["closesAt"] },
);
export type SurveyFormInput = z.output<typeof surveyFormSchema>;
