import { pgTable, uuid, varchar, text, integer, boolean, timestamp, index, unique } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { quizCategories } from "./quiz";
import { users } from "./users";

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
  (t) => [
    index("crossword_questions_org_cat_idx").on(t.organizationId, t.categoryId),
    index("crossword_questions_org_active_idx").on(t.organizationId, t.isActive),
  ],
);

export type CrosswordQuestion    = typeof crosswordQuestions.$inferSelect;
export type NewCrosswordQuestion = typeof crosswordQuestions.$inferInsert;

// ── crosswords ────────────────────────────────────────────────────
// Grid generation (Үе 2). Асуултын сангаас сонгосон үгсийг тор дээр байрлуулна.

export const CROSSWORD_STATUS = ["draft", "published"] as const;
export type CrosswordStatus = (typeof CROSSWORD_STATUS)[number];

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
    createdBy:  uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:  timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("crosswords_org_idx").on(t.organizationId),
  ],
);

export type Crossword    = typeof crosswords.$inferSelect;
export type NewCrossword = typeof crosswords.$inferInsert;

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
  (t) => [
    unique("crossword_placements_crossword_question_uniq").on(t.crosswordId, t.questionId),
    index("crossword_placements_crossword_idx").on(t.crosswordId),
  ],
);

export type CrosswordPlacement    = typeof crosswordPlacements.$inferSelect;
export type NewCrosswordPlacement = typeof crosswordPlacements.$inferInsert;
