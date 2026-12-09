import { statusCheck } from "./_status-check";
import { pgTable, uuid, varchar, text, integer, boolean, timestamp, index, unique, jsonb } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { quizCategories, QUIZ_AUDIENCE_TYPE, type QuizAudienceType } from "./quiz";
import { users } from "./users";

import { orgIsolation } from "./rls";
// audienceType утга/лэйбл quiz-ээс давхардуулахгүй, шууд дахин ашиглана
// (QUIZ_AUDIENCE_LABELS-ийг UI компонент — AudienceSelector — импортолж ашиглана).
export { QUIZ_AUDIENCE_TYPE as CROSSWORD_AUDIENCE_TYPE };
export type CrosswordAudienceType = QuizAudienceType;

/** DB-ээс уншсан түүхий утгыг аюулгүй нарийвчлана (CHECK constraint байхгүй тул). */
export function normalizeCrosswordAudienceType(value: string): CrosswordAudienceType {
  return (QUIZ_AUDIENCE_TYPE as readonly string[]).includes(value)
    ? (value as CrosswordAudienceType)
    : "all";
}

// ── crossword_questions ──────────────────────────────────────────
// Асуулт (clue) + хариултын сан — Үгийн сүлжээ модуль. quiz_questions-ээс бүрэн тусдаа.

export const crosswordQuestions = pgTable(
  "crossword_questions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    categoryId:     uuid("category_id")
      .references(() => quizCategories.id, { onDelete: "set null" }),
    question:           text("question").notNull(),
    answer:             varchar("answer", { length: 255 }).notNull(),
    answerNormalized:   varchar("answer_normalized", { length: 255 }).notNull(),
    isActive:           boolean("is_active").notNull().default(true),
    createdBy:          uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:          timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:          timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("crossword_questions_org_cat_idx").on(t.organizationId, t.categoryId),
    index("crossword_questions_org_active_idx").on(t.organizationId, t.isActive),
  ],
);

export type CrosswordQuestion    = typeof crosswordQuestions.$inferSelect;
export type NewCrosswordQuestion = typeof crosswordQuestions.$inferInsert;

// ── crosswords ────────────────────────────────────────────────────
// Grid generation (Үе 2). Асуултын сангаас сонгосон үгсийг тор дээр байрлуулна.

export const CROSSWORD_STATUS = ["draft", "published", "closed"] as const;
export type CrosswordStatus = (typeof CROSSWORD_STATUS)[number];

export const CROSSWORD_STATUS_LABELS: Record<CrosswordStatus, string> = {
  draft:     "Ноорог",
  published: "Нийтлэгдсэн",
  closed:    "Хаагдсан",
};

export const crosswords = pgTable(
  "crosswords",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title:      varchar("title", { length: 255 }).notNull(),
    gridRows:   integer("grid_rows").notNull(),
    gridCols:   integer("grid_cols").notNull(),
    status:     varchar("status", { length: 20 }).notNull().default("draft"),
    // Оролцогчийн зорилт (targeting) — quiz_targets-ийн загвартай ижил. Одоо байгаа
    // мөрүүд DEFAULT 'all'-аар автоматаар "Бүх ажилтан" болно (өмнөх зан төлөвтэй тэнцүү).
    audienceType: varchar("audience_type", { length: 20 }).notNull().default("all"),
    // БҮРТГЭЛИЙН цонх (тоглох цонх БИШ!) — энэ хугацаанд хэрэглэгч зөвхөн мэдээлэл үзэж
    // "Нэгдэх" хийнэ (crossword_participants), тор ХАРАГДАХГҮЙ. registrationClosesAt
    // өнгөрсний дараа (эсвэл админ "Тоглолт эхлүүлэх" дарж гараар өнөөдрийн цаг руу
    // шилжүүлсний дараа) л ЗӨВХӨН нэгдсэн хэрэглэгчид тоглож эхэлнэ (src/lib/crossword/phase.ts).
    // Хоёулаа nullable — quiz-ээс ЯЛГААТАЙГААР: хугацаа сонгохгүйгээр зөвхөн гараар
    // ("Тоглолт эхлүүлэх" / status="closed") удирдах боломжтой байх ёстой тул.
    registrationOpensAt:  timestamp("registration_opens_at",  { withTimezone: true }),
    registrationClosesAt: timestamp("registration_closes_at", { withTimezone: true }),
    createdBy:  uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("crosswords_org_idx").on(t.organizationId),
    index("crosswords_org_status_idx").on(t.organizationId, t.status),
    statusCheck("crosswords_status_check", t.status, CROSSWORD_STATUS),
  ],
);

export type Crossword    = typeof crosswords.$inferSelect;
export type NewCrossword = typeof crosswords.$inferInsert;

// ── crossword_targets — pre-expanded user snapshot ────────────────
// quiz_targets-ийн бүтцийг яг дахин ашигласан. audienceType="all" үед энэ хүснэгтэд
// мөр ХАДГАЛАГДАХГҮЙ — src/lib/crossword/audience.ts "all"-ийг ДИНАМИКААР
// (org-ийн бүх идэвхтэй хэрэглэгч) тооцоолно, snapshot-ын статик асуудлаас сэргийлнэ.

export const crosswordTargets = pgTable(
  "crossword_targets",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    crosswordId:    uuid("crossword_id").notNull()
      .references(() => crosswords.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [orgIsolation(),
    index("crossword_targets_crossword_user_idx").on(t.crosswordId, t.userId),
    unique("crossword_targets_crossword_user_uniq").on(t.crosswordId, t.userId),
    index("crossword_targets_user_idx").on(t.userId),
  ],
);

export type CrosswordTarget    = typeof crosswordTargets.$inferSelect;
export type NewCrosswordTarget = typeof crosswordTargets.$inferInsert;

// ── crossword_participants — бүртгэлийн үе шатанд "Нэгдэх" дарсан хэрэглэгч ──────
// Зөвхөн INSERT (onConflictDoNothing) — update/delete action байхгүй, crossword_targets-
// тэй адил write-once (тиймээс startCrosswordAttempt үүнийг дахин join хийхэд ашиглахдаа
// isCrosswordAudienceMember-ийг ДАВХАР шалгахгүй — join хийх мөчид аль хэдийн батлагдсан).

export const crosswordParticipants = pgTable(
  "crossword_participants",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    crosswordId:    uuid("crossword_id").notNull()
      .references(() => crosswords.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("crossword_participants_crossword_idx").on(t.crosswordId),
    unique("crossword_participants_crossword_user_uniq").on(t.crosswordId, t.userId),
    index("crossword_participants_user_idx").on(t.userId),
  ],
);

export type CrosswordParticipant    = typeof crosswordParticipants.$inferSelect;
export type NewCrosswordParticipant = typeof crosswordParticipants.$inferInsert;

// ── crossword_placements ─────────────────────────────────────────
// Тухайн crossword-д сонгогдсон АСУУЛТ БҮРИЙН мөр — байрласан (placed=true, row/col/
// direction/clueNumber бөглөгдсөн) эсвэл алгассан (placed=false, skipReason-той) хоёуланг
// хадгална. Энэ нь "дахин үүсгэх" (regenerate) үед анх сонгосон бүтэн жагсаалтыг
// (алгассан асуултыг ч оролцуулан) сэргээх боломж олгодог цорын ганц эх сурвалж юм.
export const crosswordPlacements = pgTable(
  "crossword_placements",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    crosswordId: uuid("crossword_id").notNull()
      .references(() => crosswords.id, { onDelete: "cascade" }),
    questionId:  uuid("question_id").notNull()
      .references(() => crosswordQuestions.id, { onDelete: "restrict" }),
    placed:     boolean("placed").notNull().default(true),
    row:        integer("row"),
    col:        integer("col"),
    direction:  varchar("direction", { length: 10 }), // across | down
    word:       varchar("word", { length: 255 }).notNull(),
    clueNumber: integer("clue_number"),
    skipReason: text("skip_reason"),
    createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    unique("crossword_placements_crossword_question_uniq").on(t.crosswordId, t.questionId),
    index("crossword_placements_crossword_idx").on(t.crosswordId),
  ],
);

export type CrosswordPlacement    = typeof crosswordPlacements.$inferSelect;
export type NewCrosswordPlacement = typeof crosswordPlacements.$inferInsert;

// ── crossword_attempts ───────────────────────────────────────────
// Тоглогчийн 1 удаагийн оролдлого — Үе 3 (тоглох). UNIQUE(crosswordId, userId):
// хэрэглэгч тухайн crossword-ийг зөвхөн НЭГ УДАА тоглоно.

export const CROSSWORD_ATTEMPT_STATUS = ["in_progress", "submitted"] as const;
export type CrosswordAttemptStatus = (typeof CROSSWORD_ATTEMPT_STATUS)[number];

export const crosswordAttempts = pgTable(
  "crossword_attempts",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    crosswordId:    uuid("crossword_id").notNull()
      .references(() => crosswords.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startedAt:            timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    submittedAt:          timestamp("submitted_at", { withTimezone: true }),
    score:                integer("score").notNull().default(0),
    baseScore:            integer("base_score").notNull().default(0),
    timeBonus:            integer("time_bonus").notNull().default(0),
    correctLettersCount:  integer("correct_letters_count").notNull().default(0),
    totalLettersCount:    integer("total_letters_count").notNull().default(0),
    status:               varchar("status", { length: 20 }).notNull().default("in_progress"),
    // 5-10 секунд тутам клиентээс autosave-ддэг {placementId: value} снапшот — зөв эсэхийг
    // шалгахгүй, зөвхөн тухайн үеийн бичсэн утгыг хадгална (submit хийх мөчид л бодно).
    draftAnswers:         jsonb("draft_answers").$type<Record<string, string>>(),
    // Хэрэглэгч ӨӨРӨӨ илгээгээгүй, admin "Хаах" дарахад draft_answers snapshot-оор
    // сервер албадан дуусгасан эсэх — тайланд (хугацааны дундаж гажуудуулахгүй) ялгах,
    // мэдэгдэл илгээхэд ашиглана.
    autoFinished:         boolean("auto_finished").notNull().default(false),
  },
  (t) => [orgIsolation(),
    unique("crossword_attempts_crossword_user_uniq").on(t.crosswordId, t.userId),
    index("crossword_attempts_org_user_idx").on(t.organizationId, t.userId),
    index("crossword_attempts_user_idx").on(t.userId),
    statusCheck("crossword_attempts_status_check", t.status, CROSSWORD_ATTEMPT_STATUS),
  ],
);

export type CrosswordAttempt    = typeof crosswordAttempts.$inferSelect;
export type NewCrosswordAttempt = typeof crosswordAttempts.$inferInsert;

// ── crossword_answers ────────────────────────────────────────────
// Оролдлого тус бүрийн байрласан үг бүрийн хариулт (бүтэн зөв эсэхийг л хадгална —
// хагас зөв үгэнд кредит өгөхгүй).

export const crosswordAnswers = pgTable(
  "crossword_answers",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    attemptId:      uuid("attempt_id").notNull()
      .references(() => crosswordAttempts.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    placementId:    uuid("placement_id").notNull()
      .references(() => crosswordPlacements.id, { onDelete: "restrict" }),
    submittedWord:  varchar("submitted_word", { length: 255 }).notNull(),
    isCorrect:      boolean("is_correct").notNull(),
  },
  (t) => [orgIsolation(),
    // Давхар submit (race) нэг placement-д хоёр мөр бичихээс DB талаас хамгаална —
    // submitCrosswordAnswers дотор "нөхцөлт UPDATE claim" логиктой хосолж ажиллана.
    unique("crossword_answers_attempt_placement_uniq").on(t.attemptId, t.placementId),
    index("crossword_answers_placement_idx").on(t.placementId),
  ],
);

export type CrosswordAnswer    = typeof crosswordAnswers.$inferSelect;
export type NewCrosswordAnswer = typeof crosswordAnswers.$inferInsert;
