import { pgTable, uuid, varchar, text, integer, boolean, timestamp, index, unique, jsonb } from "drizzle-orm/pg-core";
import { organizations } from "./organizations";
import { users } from "./users";

// ── Хэл ──────────────────────────────────────────────────────────
// Crossword-оос ялгаатай: Үг олдог модуль олон хэлтэй (mn/en). Хариулт баталгаажуулалт
// (кирилл/латин цагаан толгой) хэлээс хамаарна — src/lib/wordsearch/normalize.ts.

export const WORDSEARCH_LANGUAGE = ["mn", "en"] as const;
export type WordSearchLanguage = (typeof WORDSEARCH_LANGUAGE)[number];

export const WORDSEARCH_LANGUAGE_LABELS: Record<WordSearchLanguage, string> = {
  mn: "Монгол",
  en: "Англи",
};

/** DB-ээс уншсан түүхий утгыг аюулгүй нарийвчлана (CHECK constraint байхгүй тул). */
export function normalizeWordSearchLanguage(value: string): WordSearchLanguage {
  return (WORDSEARCH_LANGUAGE as readonly string[]).includes(value)
    ? (value as WordSearchLanguage)
    : "mn";
}

// ── wordsearch_words ────────────────────────────────────────────
// Үгийн сан — Үг олдог модуль. quiz_questions/crossword_questions-ээс бүрэн тусдаа.
// category нь ЧӨЛӨӨТ ТЕКСТ (quiz_categories FK БИШ) — нэг ангилал доор mn/en хоёр
// хэлний үг зэрэгцэн орох боломжтой байх ёстой тул нэг хэлний лавлах хүснэгтэд
// оноож болохгүй (src/server/actions/wordsearch-words.ts дахь getWordSearchCategories
// нь DISTINCT утгаар autocomplete жагсаалт өгнө).

export const wordsearchWords = pgTable(
  "wordsearch_words",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    category:         varchar("category", { length: 100 }).notNull(),
    language:         varchar("language", { length: 2 }).notNull(),
    word:             varchar("word", { length: 255 }).notNull(),
    wordNormalized:   varchar("word_normalized", { length: 255 }).notNull(),
    isActive:         boolean("is_active").notNull().default(true),
    createdBy:        uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt:        timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt:        timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // (organizationId, category) query-г UNIQUE constraint-ийн угтвар индекс аль хэдийн
    // хамардаг тул тусад нь index нэмэхгүй (доор).
    index("wordsearch_words_org_lang_idx").on(t.organizationId, t.language),
    index("wordsearch_words_org_active_idx").on(t.organizationId, t.isActive),
    // Ижил ангилал+хэлэнд ижил (normalized) үг хоёр удаа орохоос сэргийлнэ — CRUD (23505
    // catch) болон Excel импорт (onConflictDoNothing) хоёулаа энэ constraint дээр тулгуурлана.
    unique("wordsearch_words_org_cat_lang_word_uniq").on(t.organizationId, t.category, t.language, t.wordNormalized),
  ],
);

export type WordSearchWord    = typeof wordsearchWords.$inferSelect;
export type NewWordSearchWord = typeof wordsearchWords.$inferInsert;

// ── wordsearch_puzzles / wordsearch_placements ──────────────────────
// Grid generation (Үе 2). Ангилал+хэлээр сонгосон үгсийг 8 чиглэлтэй торон дээр
// байрлуулна — src/lib/wordsearch/generate.ts.

export const WORDSEARCH_STATUS = ["draft", "published", "closed"] as const;
export type WordSearchStatus = (typeof WORDSEARCH_STATUS)[number];

export const WORDSEARCH_STATUS_LABELS: Record<WordSearchStatus, string> = {
  draft:     "Ноорог",
  published: "Нийтлэгдсэн",
  closed:    "Хаагдсан",
};

export function normalizeWordSearchStatus(value: string): WordSearchStatus {
  return (WORDSEARCH_STATUS as readonly string[]).includes(value)
    ? (value as WordSearchStatus)
    : "draft";
}

export const wordsearchPuzzles = pgTable(
  "wordsearch_puzzles",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    title:    varchar("title", { length: 255 }).notNull(),
    gridRows: integer("grid_rows").notNull(),
    gridCols: integer("grid_cols").notNull(),
    language: varchar("language", { length: 2 }).notNull(),
    status:   varchar("status", { length: 20 }).notNull().default("draft"),
    // Бүрэн дүүргэсэн matrix (үгийн үсэг + filler хоёуланг агуулна) — crossword-оос ялгаатай
    // нь word search-д ямагт бүрэн дүүргэгддэг тул NOT NULL.
    gridLetters: jsonb("grid_letters").$type<string[][]>().notNull(),
    createdBy: uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("wordsearch_puzzles_org_idx").on(t.organizationId),
    index("wordsearch_puzzles_org_status_idx").on(t.organizationId, t.status),
  ],
);

export type WordSearchPuzzle    = typeof wordsearchPuzzles.$inferSelect;
export type NewWordSearchPuzzle = typeof wordsearchPuzzles.$inferInsert;

// Тухайн puzzle-д сонгогдсон ҮГ БҮРИЙН мөр — байрласан (placed=true, startRow/startCol/dr/dc
// бөглөгдсөн) эсвэл алгассан (placed=false, skipReason-той) хоёуланг хадгална. "Дахин үүсгэх"
// үед анх сонгосон бүтэн жагсаалтыг (алгассан үгийг ч оролцуулан) сэргээх цорын ганц эх сурвалж.
export const wordsearchPlacements = pgTable(
  "wordsearch_placements",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    puzzleId: uuid("puzzle_id").notNull()
      .references(() => wordsearchPuzzles.id, { onDelete: "cascade" }),
    wordId: uuid("word_id").notNull()
      .references(() => wordsearchWords.id, { onDelete: "restrict" }),
    placed:     boolean("placed").notNull().default(true),
    startRow:   integer("start_row"),
    startCol:   integer("start_col"),
    dr:         integer("dr"), // -1 | 0 | 1
    dc:         integer("dc"), // -1 | 0 | 1
    word:       varchar("word", { length: 255 }).notNull(), // snapshot (normalized)
    skipReason: text("skip_reason"),
    createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("wordsearch_placements_puzzle_word_uniq").on(t.puzzleId, t.wordId),
    index("wordsearch_placements_puzzle_idx").on(t.puzzleId),
  ],
);

export type WordSearchPlacement    = typeof wordsearchPlacements.$inferSelect;
export type NewWordSearchPlacement = typeof wordsearchPlacements.$inferInsert;
