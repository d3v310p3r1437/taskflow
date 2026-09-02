import { pgTable, uuid, varchar, boolean, timestamp, index, unique } from "drizzle-orm/pg-core";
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
