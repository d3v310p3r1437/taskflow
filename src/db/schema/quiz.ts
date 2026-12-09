import { statusCheck } from "./_status-check";
import {
  pgTable, uuid, varchar, text, integer, boolean, timestamp, index, unique, jsonb,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

import { orgIsolation } from "./rls";
// ── Difficulty constants ───────────────────────────────────────

export const QUIZ_DIFFICULTY = ["easy", "medium", "hard"] as const;
export type QuizDifficulty = (typeof QUIZ_DIFFICULTY)[number];
export const QUIZ_DIFFICULTY_LABELS: Record<QuizDifficulty, string> = {
  easy:   "Амархан",
  medium: "Дунд",
  hard:   "Хэцүү",
};
export const QUIZ_DIFFICULTY_POINTS: Record<QuizDifficulty, number> = {
  easy:   1,
  medium: 2,
  hard:   3,
};

// ── quiz_categories ────────────────────────────────────────────

export const quizCategories = pgTable(
  "quiz_categories",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    name:           varchar("name", { length: 255 }).notNull(),
    description:    text("description"),
    sortOrder:      integer("sort_order").notNull().default(0),
    isActive:       boolean("is_active").notNull().default(true),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("quiz_categories_org_sort_idx").on(t.organizationId, t.sortOrder),
  ],
);

// ── quiz_questions ─────────────────────────────────────────────

export const quizQuestions = pgTable(
  "quiz_questions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    categoryId:     uuid("category_id").notNull()
      .references(() => quizCategories.id, { onDelete: "restrict" }),
    text:           text("text").notNull(),
    imageUrl:       varchar("image_url", { length: 500 }),
    difficulty:     varchar("difficulty", { length: 10 }).notNull().default("easy"),
    points:         integer("points").notNull().default(1),
    explanation:    text("explanation"),
    isActive:       boolean("is_active").notNull().default(true),
    createdBy:      uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:      timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("quiz_questions_org_cat_diff_idx").on(t.organizationId, t.categoryId, t.difficulty),
  ],
);

// ── quiz_answers ───────────────────────────────────────────────
// 2–6 answers per question, exactly one is_correct=true — enforced server-side.

export const quizAnswers = pgTable("quiz_answers", {
  id:             uuid("id").primaryKey().defaultRandom(),
  questionId:     uuid("question_id").notNull()
    .references(() => quizQuestions.id, { onDelete: "cascade" }),
  organizationId: uuid("organization_id").notNull()
    .references(() => organizations.id, { onDelete: "cascade" }),
  text:           text("text").notNull(),
  imageUrl:       varchar("image_url", { length: 500 }),
  isCorrect:      boolean("is_correct").notNull().default(false),
  sortOrder:      integer("sort_order").notNull().default(0),
  createdAt:      timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
}, () => [orgIsolation()]);

// ── Quiz (test) constants ──────────────────────────────────────

export const QUIZ_STATUS = ["draft", "published", "closed"] as const;
export type QuizStatus = (typeof QUIZ_STATUS)[number];
export const QUIZ_STATUS_LABELS: Record<QuizStatus, string> = {
  draft:     "Ноорог",
  published: "Нийтлэгдсэн",
  closed:    "Хаагдсан",
};

// mode нь QUIZ_MODE (validators)-той нийцнэ: "standard" | "live" | "practice" | "compliance"
export const QUIZ_MODE_LABELS: Record<string, string> = {
  standard:   "Энгийн тест",
  live:       "Уралдаан",
  practice:   "Дадлага",
  compliance: "Заавал",
};

export const QUIZ_AUDIENCE_TYPE = ["all", "units", "positions", "users"] as const;
export type QuizAudienceType = (typeof QUIZ_AUDIENCE_TYPE)[number];
export const QUIZ_AUDIENCE_LABELS: Record<QuizAudienceType, string> = {
  all:       "Бүх ажилтан",
  units:     "Нэгжүүд",
  positions: "Албан тушаал",
  users:     "Тодорхой ажилтнууд",
};

export const QUIZ_RESULT_VISIBILITY = ["answers", "score_only"] as const;
export type QuizResultVisibility = (typeof QUIZ_RESULT_VISIBILITY)[number];
export const QUIZ_RESULT_VISIBILITY_LABELS: Record<QuizResultVisibility, string> = {
  answers:    "Зөв хариулт харуулах",
  score_only: "Зөвхөн оноо харуулах",
};

export const QUIZ_ATTEMPT_STATUS = ["in_progress", "submitted", "expired"] as const;
export type QuizAttemptStatus = (typeof QUIZ_ATTEMPT_STATUS)[number];

// ── quizzes ────────────────────────────────────────────────────

export type QuizAudienceSelection = { unitIds: string[]; positionIds: string[]; userIds: string[] };

export const quizzes = pgTable(
  "quizzes",
  {
    id:                 uuid("id").primaryKey().defaultRandom(),
    organizationId:     uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title:              varchar("title", { length: 500 }).notNull(),
    description:        text("description"),
    audienceType:       varchar("audience_type", { length: 20 }).notNull().default("all"),
    availableFrom:      timestamp("available_from", { withTimezone: true }).notNull(),
    availableTo:        timestamp("available_to", { withTimezone: true }).notNull(),
    durationMinutes:    integer("duration_minutes").notNull(),
    passThreshold:      integer("pass_threshold").notNull().default(80),
    maxAttempts:        integer("max_attempts").notNull().default(2),
    resultVisibility:   varchar("result_visibility", { length: 20 }).notNull().default("score_only"),
    certificateEnabled: boolean("certificate_enabled").notNull().default(false),
    mode:               varchar("mode", { length: 20 }).notNull().default("standard"),
    // Compliance (заавал) тест: тэнцэх эцсийн хугацаа. Хэтэрсэн ба тэнцээгүй бол
    // ажилтныг зөвхөн /quiz руу хязгаарлана (checkComplianceGate). Nullable — зөвхөн
    // mode="compliance"-д утгатай.
    complianceDueAt:    timestamp("compliance_due_at", { withTimezone: true }),
    // QUIZ-008 / Q-32: заавал тестийн аудитори динамик — үүсгэх үеийн түүхий сонголт (units/positions/
    // users). NULL = 4.7-оос өмнөх тест (quiz_targets snapshot хэвээр) эсвэл audienceType="all".
    audienceSelection:  jsonb("audience_selection").$type<QuizAudienceSelection>(),
    // Шинэ ажилтны эцсийн хугацаа = max(complianceDueAt, ажилд орсон өдөр + N хоног). Анхдагч 14.
    complianceGraceDays: integer("compliance_grace_days"),
    liveStartType:      varchar("live_start_type", { length: 20 }).notNull().default("manual"),
    liveScheduledAt:    timestamp("live_scheduled_at", { withTimezone: true }),
    status:             varchar("status", { length: 20 }).notNull().default("draft"),
    createdBy:          uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:          timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:          timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("quizzes_org_status_idx").on(t.organizationId, t.status),
    statusCheck("quizzes_status_check", t.status, QUIZ_STATUS),
  ],
);

// ── quiz_composition ───────────────────────────────────────────

export const quizComposition = pgTable(
  "quiz_composition",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    quizId:         uuid("quiz_id").notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    categoryId:     uuid("category_id").notNull()
      .references(() => quizCategories.id, { onDelete: "restrict" }),
    difficulty:     varchar("difficulty", { length: 10 }).notNull(),
    questionCount:  integer("question_count").notNull(),
  },
  (t) => [orgIsolation(),
    index("quiz_composition_quiz_idx").on(t.quizId),
  ],
);

// ── quiz_targets — pre-expanded user snapshot ──────────────────
// Resolved at create/publish time: unit/position → individual user IDs.

export const quizTargets = pgTable(
  "quiz_targets",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    quizId:         uuid("quiz_id").notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [orgIsolation(),
    index("quiz_targets_quiz_user_idx").on(t.quizId, t.userId),
    unique("quiz_targets_quiz_user_uniq").on(t.quizId, t.userId),
    index("quiz_targets_user_idx").on(t.userId),
  ],
);

// ── quiz_attempts ──────────────────────────────────────────────

export const quizAttempts = pgTable(
  "quiz_attempts",
  {
    id:            uuid("id").primaryKey().defaultRandom(),
    quizId:        uuid("quiz_id").notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:        uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    attemptNumber: integer("attempt_number").notNull().default(1),
    startedAt:     timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    submittedAt:   timestamp("submitted_at", { withTimezone: true }),
    score:         integer("score").notNull().default(0),
    maxScore:      integer("max_score").notNull().default(0),
    percentage:    integer("percentage").notNull().default(0),
    passed:        boolean("passed").notNull().default(false),
    status:        varchar("status", { length: 20 }).notNull().default("in_progress"),
  },
  (t) => [orgIsolation(),
    index("quiz_attempts_quiz_user_idx").on(t.quizId, t.userId),
    index("quiz_attempts_user_idx").on(t.userId),
    statusCheck("quiz_attempts_status_check", t.status, QUIZ_ATTEMPT_STATUS),
  ],
);

// ── quiz_attempt_questions ─────────────────────────────────────
// Snapshot of questions selected for an attempt + user's answer.

export const quizAttemptQuestions = pgTable(
  "quiz_attempt_questions",
  {
    id:               uuid("id").primaryKey().defaultRandom(),
    attemptId:        uuid("attempt_id").notNull()
      .references(() => quizAttempts.id, { onDelete: "cascade" }),
    organizationId:   uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    questionId:       uuid("question_id").notNull()
      .references(() => quizQuestions.id, { onDelete: "restrict" }),
    selectedAnswerId: uuid("selected_answer_id"),
    isCorrect:        boolean("is_correct"),
    pointsEarned:     integer("points_earned").notNull().default(0),
    // QUIZ-005 / Q-14: илгээх үеийн snapshot — асуултын оноо ба зөв хариулт хожим өөрчлөгдсөн ч
    // дүн, review хэвээр. NULL = 4.7-оос өмнөх (backfill хийгдээгүй) эсвэл дуусаагүй оролдлого.
    pointsPossible:   integer("points_possible"),
    correctAnswerId:  uuid("correct_answer_id"),
    sortOrder:        integer("sort_order").notNull().default(0),
  },
  (t) => [orgIsolation(),
    index("quiz_attempt_questions_attempt_idx").on(t.attemptId),
  ],
);

// ── Inferred types ─────────────────────────────────────────────

export type QuizCategory    = typeof quizCategories.$inferSelect;
export type NewQuizCategory = typeof quizCategories.$inferInsert;
export type QuizQuestion    = typeof quizQuestions.$inferSelect;
export type NewQuizQuestion = typeof quizQuestions.$inferInsert;
export type QuizAnswer      = typeof quizAnswers.$inferSelect;
export type NewQuizAnswer   = typeof quizAnswers.$inferInsert;

export type Quiz             = typeof quizzes.$inferSelect;
export type NewQuiz          = typeof quizzes.$inferInsert;
export type QuizAttempt      = typeof quizAttempts.$inferSelect;
export type QuizAttemptQuestion = typeof quizAttemptQuestions.$inferSelect;

// ── Live quiz constants ────────────────────────────────────────

export const LIVE_SESSION_STATUS = ["lobby", "active", "question_result", "finished"] as const;
export type LiveSessionStatus = (typeof LIVE_SESSION_STATUS)[number];
export const LIVE_SESSION_STATUS_LABELS: Record<LiveSessionStatus, string> = {
  lobby:           "Хүлээж байна",
  active:          "Явагдаж байна",
  question_result: "Дүн харуулж байна",
  finished:        "Дууссан",
};

// ── live_sessions ──────────────────────────────────────────────

export const liveSessions = pgTable(
  "live_sessions",
  {
    id:                   uuid("id").primaryKey().defaultRandom(),
    quizId:               uuid("quiz_id").notNull()
      .references(() => quizzes.id, { onDelete: "cascade" }),
    organizationId:       uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    status:               varchar("status", { length: 30 }).notNull().default("lobby"),
    participantLimit:     integer("participant_limit"),   // nullable — хоосон бол хязгааргүй (soft cap)
    // Зохион байгуулагч өөрөө оролцох эсэх. false бол host зөвхөн ажиглагч (оноогүй, леадербордод орохгүй).
    hostPlays:            boolean("host_plays").notNull().default(true),
    // Тогтоосон цагт СЕРВЕР талаас автоматаар эхлэх (nullable). tick шалгаж lobby→active болгоно.
    scheduledStartAt:     timestamp("scheduled_start_at", { withTimezone: true }),
    currentQuestionIndex: integer("current_question_index").notNull().default(0),
    questionStartedAt:    timestamp("question_started_at", { withTimezone: true }),
    startedAt:            timestamp("started_at", { withTimezone: true }),
    finishedAt:           timestamp("finished_at", { withTimezone: true }),
    createdBy:            uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:            timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:            timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("live_sessions_org_status_idx").on(t.organizationId, t.status),
    index("live_sessions_quiz_idx").on(t.quizId),
    statusCheck("live_sessions_status_check", t.status, LIVE_SESSION_STATUS),
  ],
);

// ── live_session_questions ─────────────────────────────────────
// Snapshot of the question order + per-question duration for a session.

export const liveSessionQuestions = pgTable(
  "live_session_questions",
  {
    id:              uuid("id").primaryKey().defaultRandom(),
    sessionId:       uuid("session_id").notNull()
      .references(() => liveSessions.id, { onDelete: "cascade" }),
    organizationId:  uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    questionId:      uuid("question_id").notNull()
      .references(() => quizQuestions.id, { onDelete: "restrict" }),
    sortOrder:       integer("sort_order").notNull().default(0),
    durationSeconds: integer("duration_seconds").notNull().default(30),
  },
  (t) => [orgIsolation(),
    index("live_session_questions_session_sort_idx").on(t.sessionId, t.sortOrder),
  ],
);

// ── live_participants ──────────────────────────────────────────

export const liveParticipants = pgTable(
  "live_participants",
  {
    id:                    uuid("id").primaryKey().defaultRandom(),
    sessionId:             uuid("session_id").notNull()
      .references(() => liveSessions.id, { onDelete: "cascade" }),
    organizationId:        uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:                uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt:              timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
    totalScore:            integer("total_score").notNull().default(0),
    joinedAtQuestionIndex: integer("joined_at_question_index").notNull().default(0),
  },
  (t) => [orgIsolation(),
    unique("live_participants_session_user_uniq").on(t.sessionId, t.userId),
    index("live_participants_session_score_idx").on(t.sessionId, t.totalScore),
    index("live_participants_user_idx").on(t.userId),
  ],
);

// ── live_answers ───────────────────────────────────────────────

export const liveAnswers = pgTable(
  "live_answers",
  {
    id:               uuid("id").primaryKey().defaultRandom(),
    sessionId:        uuid("session_id").notNull()
      .references(() => liveSessions.id, { onDelete: "cascade" }),
    organizationId:   uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    participantId:    uuid("participant_id").notNull()
      .references(() => liveParticipants.id, { onDelete: "cascade" }),
    questionId:       uuid("question_id").notNull()
      .references(() => quizQuestions.id, { onDelete: "restrict" }),
    selectedAnswerId: uuid("selected_answer_id"),
    isCorrect:        boolean("is_correct").notNull().default(false),
    answerTimeMs:     integer("answer_time_ms").notNull().default(0),
    score:            integer("score").notNull().default(0),
    answeredAt:       timestamp("answered_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("live_answers_session_participant_question_uniq").on(t.sessionId, t.participantId, t.questionId),
    index("live_answers_session_question_idx").on(t.sessionId, t.questionId),
  ],
);

export type LiveSession          = typeof liveSessions.$inferSelect;
export type LiveSessionQuestion  = typeof liveSessionQuestions.$inferSelect;
export type LiveParticipant      = typeof liveParticipants.$inferSelect;
export type LiveAnswer           = typeof liveAnswers.$inferSelect;
