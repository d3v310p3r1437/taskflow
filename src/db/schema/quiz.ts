import {
  pgTable, uuid, varchar, text, integer, boolean, timestamp, index,
} from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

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
  (t) => [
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
  (t) => [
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
});

// ── Inferred types ─────────────────────────────────────────────

export type QuizCategory    = typeof quizCategories.$inferSelect;
export type NewQuizCategory = typeof quizCategories.$inferInsert;
export type QuizQuestion    = typeof quizQuestions.$inferSelect;
export type NewQuizQuestion = typeof quizQuestions.$inferInsert;
export type QuizAnswer      = typeof quizAnswers.$inferSelect;
export type NewQuizAnswer   = typeof quizAnswers.$inferInsert;
