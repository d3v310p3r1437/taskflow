import {
  pgTable, uuid, varchar, text, integer, boolean, timestamp, index,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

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
  (t) => [
    index("surveys_org_status_idx").on(t.organizationId, t.status),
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
  (t) => [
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
  (t) => [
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
  (t) => [
    index("survey_targets_survey_idx").on(t.surveyId),
  ],
);

// ── Inferred types ─────────────────────────────────────────────

export type Survey                = typeof surveys.$inferSelect;
export type NewSurvey             = typeof surveys.$inferInsert;
export type SurveyQuestion        = typeof surveyQuestions.$inferSelect;
export type NewSurveyQuestion     = typeof surveyQuestions.$inferInsert;
export type SurveyQuestionOption  = typeof surveyQuestionOptions.$inferSelect;
export type SurveyTarget          = typeof surveyTargets.$inferSelect;
