import { z } from "zod";
import { m } from "./messages";
import {
  QUIZ_DIFFICULTY,
  QUIZ_AUDIENCE_TYPE,
  QUIZ_RESULT_VISIBILITY,
} from "@/db/schema/quiz";

export const QUIZ_MODE = ["standard", "live", "practice", "compliance"] as const;
export const LIVE_START_TYPE = ["manual", "scheduled"] as const;

// ── Category ───────────────────────────────────────────────────

export const categoryFormSchema = z.object({
  name:        z.string().min(1, m.required).max(255, m.max(255)),
  description: z.string().max(1000, m.max(1000)).optional().or(z.literal("")),
});
export type CategoryFormInput = z.output<typeof categoryFormSchema>;

// ── Answer row inside question form ───────────────────────────

export const answerSchema = z.object({
  id:        z.string().uuid(m.uuid).optional(), // QUIZ-005: existing answer (edit keeps its id)
  text:      z.string().min(1, m.required),
  imageUrl:  z.string().max(500).optional().or(z.literal("")),
  isCorrect: z.boolean(),
});

// ── Question ───────────────────────────────────────────────────

export const questionFormSchema = z.object({
  categoryId:  z.string().uuid(m.uuid),
  text:        z.string().min(1, m.required),
  imageUrl:    z.string().max(500).optional().or(z.literal("")),
  difficulty:  z.enum(QUIZ_DIFFICULTY, { message: m.enum }),
  explanation: z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  answers:     z.array(answerSchema)
    .min(2, "Хамгийн багадаа 2 хариулт оруулна уу.")
    .max(6, "Хамгийн ихдээ 6 хариулт оруулна уу."),
}).superRefine((val, ctx) => {
  const correctCount = val.answers.filter((a) => a.isCorrect).length;
  if (correctCount !== 1) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["answers"],
      message: "Яг нэг зөв хариулт сонгоно уу.",
    });
  }
});

export type QuestionFormInput = z.output<typeof questionFormSchema>;

// ── Quiz composition row ───────────────────────────────────────

export const quizCompositionRowSchema = z.object({
  categoryId:    z.string().uuid(m.uuid),
  difficulty:    z.enum(QUIZ_DIFFICULTY, { message: m.enum }),
  questionCount: z.coerce.number().int(m.integer).min(1, m.minNumber(1)),
});
export type QuizCompositionRowInput = z.output<typeof quizCompositionRowSchema>;

// ── Quiz form ──────────────────────────────────────────────────

export const quizFormSchema = z.object({
  title:              z.string().min(1, m.required).max(500, m.max(500)),
  description:        z.string().max(2000, m.max(2000)).optional().or(z.literal("")),
  audienceType:       z.enum(QUIZ_AUDIENCE_TYPE, { message: m.enum }),
  targetIds:          z.array(z.string().uuid(m.uuid)).default([]),
  availableFrom:      z.string().min(1, m.required),
  availableTo:        z.string().min(1, m.required),
  durationMinutes:    z.coerce.number().int(m.integer).min(0, m.minNumber(0)).max(480, m.maxNumber(480)),
  passThreshold:      z.coerce.number().int(m.integer).min(1, m.minNumber(1)).max(100, m.maxNumber(100)).default(80),
  maxAttempts:        z.coerce.number().int(m.integer).min(1, m.minNumber(1)).max(5, m.maxNumber(5)).default(2),
  resultVisibility:   z.enum(QUIZ_RESULT_VISIBILITY, { message: m.enum }),
  certificateEnabled: z.boolean().default(false),
  mode:               z.enum(QUIZ_MODE).default("standard"),
  liveStartType:      z.enum(LIVE_START_TYPE).default("manual"),
  liveScheduledAt:    z.string().optional().or(z.literal("")),
  // Compliance (заавал) тест: тэнцэх эцсийн хугацаа (datetime-local string).
  complianceDueAt:    z.string().optional().or(z.literal("")),
  // QUIZ-008: шинэ ажилтанд ажилд орсон өдрөөс өгөх хоног (заавал тест)
  complianceGraceDays: z.coerce.number({ message: m.number }).int(m.integer).min(1, m.minNumber(1)).max(365, m.maxNumber(365)).optional(),
  compositions:       z.array(quizCompositionRowSchema).default([]),
}).refine(
  // Standard ба compliance: тоолуур заавал (≥5 мин). Практис тоолуургүй (0), live огт хамаагүй.
  (d) => (d.mode !== "standard" && d.mode !== "compliance") || d.durationMinutes >= 5,
  { message: m.minNumber(5), path: ["durationMinutes"] },
).refine(
  // Compliance тэнцэх эцсийн хугацаа заавал.
  (d) => d.mode !== "compliance" || (!!d.complianceDueAt && d.complianceDueAt.length > 0),
  { message: m.required, path: ["complianceDueAt"] },
).refine(
  // Тэнцэх эцсийн хугацаа ирээдүйд байх ёстой — өнгөрсөн огноо тавьвал publish хиймэгц
  // бүх ажилтан шууд түгжигдэнэ (gate: complianceDueAt < now). Ажилтанд бэлдэх хугацаа өг.
  (d) => d.mode !== "compliance" || !d.complianceDueAt || new Date(d.complianceDueAt) > new Date(),
  { message: "Тэнцэх эцсийн хугацаа ирээдүйд байх ёстой.", path: ["complianceDueAt"] },
).refine(
  // Live болон compliance нээлттэй sentinel цонх ашигладаг тул шалгахгүй.
  (d) => d.mode === "live" || d.mode === "compliance" || new Date(d.availableTo) > new Date(d.availableFrom),
  { message: "Дуусах хугацаа эхлэх хугацаанаас хойш байх ёстой.", path: ["availableTo"] },
).refine(
  (d) => d.audienceType === "all" || d.targetIds.length > 0,
  { message: "Зорилтот хүрээ сонгоно уу.", path: ["targetIds"] },
).refine(
  (d) => d.mode === "live" || d.compositions.length > 0,
  { message: "Хамгийн багадаа 1 найрлага оруулна уу.", path: ["compositions"] },
);
export type QuizFormInput = z.output<typeof quizFormSchema>;

// ── Live session question row ───────────────────────────────────

export const liveSessionQuestionRowSchema = z.object({
  questionId:      z.string().uuid(m.uuid),
  sortOrder:       z.coerce.number().int().min(0),
  durationSeconds: z.coerce.number().int(m.integer).min(5, m.minNumber(5)).max(120, m.maxNumber(120)),
});
export type LiveSessionQuestionRowInput = z.output<typeof liveSessionQuestionRowSchema>;

// ── Create live session ────────────────────────────────────────

// Оролцогчийн лимит (soft cap) — хоосон бол хязгааргүй. "" эсвэл undefined → null.
const participantLimitSchema = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? null : v),
  z.coerce.number().int(m.integer).min(1, m.minNumber(1)).max(500, m.maxNumber(500)).nullable(),
).default(null);

// Зохион байгуулагч өөрөө оролцох эсэх (checkbox) — анхны утга ТИЙМ.
const hostPlaysSchema = z.boolean().default(true);

// Тогтоосон эхлэх цаг (datetime-local string) — хоосон бол автомат эхлэлтгүй.
// Ирээдүйн цаг эсэхийг серверт (createLiveSession) дахин шалгана.
const scheduledStartAtSchema = z.preprocess(
  (v) => (v === "" || v === undefined || v === null ? null : v),
  z.string().nullable(),
).default(null);

const manualLiveSessionSchema = z.object({
  quizId:           z.string().uuid(m.uuid),
  selectionMode:    z.literal("manual"),
  participantLimit: participantLimitSchema,
  hostPlays:        hostPlaysSchema,
  scheduledStartAt: scheduledStartAtSchema,
  questions:        z.array(liveSessionQuestionRowSchema)
    .min(1, "Хамгийн багадаа 1 асуулт сонгоно уу.")
    .max(50, "Хамгийн ихдээ 50 асуулт оруулж болно."),
});

const randomLiveSessionSchema = z.object({
  quizId:           z.string().uuid(m.uuid),
  selectionMode:    z.literal("random"),
  participantLimit: participantLimitSchema,
  hostPlays:        hostPlaysSchema,
  scheduledStartAt: scheduledStartAtSchema,
  categoryIds:      z.array(z.string().uuid()).default([]),
  difficulties:     z.array(z.enum(QUIZ_DIFFICULTY))
    .min(1, "Хамгийн багадаа 1 хүндрэл сонгоно уу."),
  count:            z.coerce.number().int().min(1, m.minNumber(1)).max(50, m.maxNumber(50)),
  durationSeconds:  z.coerce.number().int().min(5, m.minNumber(5)).max(120, m.maxNumber(120)),
});

export const createLiveSessionSchema = z.discriminatedUnion("selectionMode", [
  manualLiveSessionSchema,
  randomLiveSessionSchema,
]);
export type CreateLiveSessionInput = z.output<typeof createLiveSessionSchema>;
