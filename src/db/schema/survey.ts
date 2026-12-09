import { statusCheck } from "./_status-check";
import {
  pgTable, uuid, varchar, text, integer, boolean, timestamp, index, unique,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

import { orgIsolation } from "./rls";
// ── Survey constants ───────────────────────────────────────────
// Судалгаа нь тестээс ТУСДАА: зөв хариултгүй, оноо/тэнцэх/дүнгүй — санал цуглуулах.

export const SURVEY_STATUS = ["draft", "published", "closed"] as const;
export type SurveyStatus = (typeof SURVEY_STATUS)[number];
export const SURVEY_STATUS_LABELS: Record<SurveyStatus, string> = {
  draft:     "Ноорог",
  published: "Нийтлэгдсэн",
  closed:    "Хаагдсан",
};

export const SURVEY_AUDIENCE_TYPE = ["all", "units", "positions", "users"] as const;
export type SurveyAudienceType = (typeof SURVEY_AUDIENCE_TYPE)[number];
export const SURVEY_AUDIENCE_LABELS: Record<SurveyAudienceType, string> = {
  all:       "Бүх ажилтан",
  units:     "Нэгжүүд",
  positions: "Албан тушаал",
  users:     "Тодорхой ажилтнууд",
};

export const SURVEY_QUESTION_TYPE = ["single", "multiple", "likert", "text"] as const;
export type SurveyQuestionType = (typeof SURVEY_QUESTION_TYPE)[number];
export const SURVEY_QUESTION_TYPE_LABELS: Record<SurveyQuestionType, string> = {
  single:   "Нэг сонголт",
  multiple: "Олон сонголт",
  likert:   "Үнэлгээний шат (Likert)",
  text:     "Чөлөөт текст",
};

// target_type of survey_targets — түүхий сонголт (unit/position/user), Үе 2-т задлана.
export const SURVEY_TARGET_TYPE = ["unit", "position", "user"] as const;
export type SurveyTargetType = (typeof SURVEY_TARGET_TYPE)[number];

// ── surveys ────────────────────────────────────────────────────

export const surveys = pgTable(
  "surveys",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title:          varchar("title", { length: 500 }).notNull(),
    description:    text("description"),
    audienceType:   varchar("audience_type", { length: 20 }).notNull().default("all"),
    isAnonymous:    boolean("is_anonymous").notNull().default(false),
    isMandatory:    boolean("is_mandatory").notNull().default(false),
    // Nullable — хоосон бол үргэлж нээлттэй (хугацаагүй) судалгаа.
    opensAt:        timestamp("opens_at", { withTimezone: true }),
    closesAt:       timestamp("closes_at", { withTimezone: true }),
    status:         varchar("status", { length: 20 }).notNull().default("draft"),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("surveys_org_status_idx").on(t.organizationId, t.status),
    statusCheck("surveys_status_check", t.status, SURVEY_STATUS),
  ],
);

// ── survey_questions ───────────────────────────────────────────

export const surveyQuestions = pgTable(
  "survey_questions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    surveyId:       uuid("survey_id").notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    text:           text("text").notNull(),
    type:           varchar("type", { length: 20 }).notNull(),
    isRequired:     boolean("is_required").notNull().default(false),
    sortOrder:      integer("sort_order").notNull().default(0),
    // Likert-only тохиргоо (бусад төрөлд null).
    likertPoints:   integer("likert_points"),
    likertMinLabel: varchar("likert_min_label", { length: 200 }),
    likertMaxLabel: varchar("likert_max_label", { length: 200 }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("survey_questions_survey_sort_idx").on(t.surveyId, t.sortOrder),
  ],
);

// ── survey_question_options ────────────────────────────────────
// single/multiple төрлийн сонголтууд.

export const surveyQuestionOptions = pgTable(
  "survey_question_options",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    questionId:     uuid("question_id").notNull()
      .references(() => surveyQuestions.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    text:           text("text").notNull(),
    sortOrder:      integer("sort_order").notNull().default(0),
  },
  (t) => [orgIsolation(),
    index("survey_question_options_question_sort_idx").on(t.questionId, t.sortOrder),
  ],
);

// ── survey_targets — түүхий targeting сонголт ──────────────────
// target_type: unit|position|user. Бодит оролцогч руу задлах нь Үе 2-т.

export const surveyTargets = pgTable(
  "survey_targets",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    surveyId:       uuid("survey_id").notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    targetType:     varchar("target_type", { length: 20 }).notNull(),
    targetId:       uuid("target_id").notNull(),
  },
  (t) => [orgIsolation(),
    index("survey_targets_survey_idx").on(t.surveyId),
  ],
);

// ── survey_responses — нэг хүн нэг хариулт ──────────────────────
// user_id ҮРГЭЛЖ хадгалагдана (давхардал/засах эрх шалгахад л). Анонимаар судалгааны
// тайлан query нь user_id-г ХЭЗЭЭ Ч буцаахгүй — зөвхөн aggregate тоо гаргана.

export const surveyResponses = pgTable(
  "survey_responses",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    surveyId:       uuid("survey_id").notNull()
      .references(() => surveys.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    submittedAt:    timestamp("submitted_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("survey_responses_survey_user_uq").on(t.surveyId, t.userId),
    index("survey_responses_survey_idx").on(t.surveyId),
    index("survey_responses_user_idx").on(t.userId),
  ],
);

// ── survey_answers — хариулт (төрлөөр) ─────────────────────────
// single/likert/text → 1 мөр. multiple → асуулт тус бүр олон мөр.
//   answer_option_id : single/multiple сонголт
//   answer_text      : text чөлөөт хариулт
//   answer_likert    : likert утга (1..likert_points)

export const surveyAnswers = pgTable(
  "survey_answers",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    responseId:     uuid("response_id").notNull()
      .references(() => surveyResponses.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    questionId:     uuid("question_id").notNull()
      .references(() => surveyQuestions.id, { onDelete: "cascade" }),
    answerOptionId: uuid("answer_option_id")
      .references(() => surveyQuestionOptions.id, { onDelete: "cascade" }),
    answerText:     text("answer_text"),
    answerLikert:   integer("answer_likert"),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("survey_answers_response_idx").on(t.responseId),
    index("survey_answers_question_idx").on(t.questionId),
  ],
);

// ── Inferred types ─────────────────────────────────────────────

export type Survey                = typeof surveys.$inferSelect;
export type NewSurvey             = typeof surveys.$inferInsert;
export type SurveyQuestion        = typeof surveyQuestions.$inferSelect;
export type NewSurveyQuestion     = typeof surveyQuestions.$inferInsert;
export type SurveyQuestionOption  = typeof surveyQuestionOptions.$inferSelect;
export type SurveyTarget          = typeof surveyTargets.$inferSelect;
export type SurveyResponse        = typeof surveyResponses.$inferSelect;
export type SurveyAnswer          = typeof surveyAnswers.$inferSelect;
