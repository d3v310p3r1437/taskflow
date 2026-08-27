import { pgTable, uuid, varchar, text, boolean, timestamp, index } from "drizzle-orm/pg-core";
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
