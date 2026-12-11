import { statusCheck } from "./_status-check";
import { pgTable, uuid, varchar, text, integer, boolean, timestamp, index, unique, uniqueIndex, jsonb, check } from "drizzle-orm/pg-core";
import { sql } from "drizzle-orm";
import { organizations } from "./organizations";
import { QUIZ_AUDIENCE_TYPE, type QuizAudienceType } from "./quiz";
import { users } from "./users";

import { orgIsolation } from "./rls";
// audienceType утга/лэйбл quiz-ээс давхардуулахгүй, шууд дахин ашиглана (crossword.ts-ийн
// ижил зарчим — AudienceSelector UI компонент QUIZ_AUDIENCE_LABELS-ийг шууд импортолж ашиглана).
export { QUIZ_AUDIENCE_TYPE as WORDSEARCH_AUDIENCE_TYPE };
export type WordSearchAudienceType = QuizAudienceType;

/** DB-ээс уншсан түүхий утгыг аюулгүй нарийвчлана (CHECK constraint байхгүй тул). */
export function normalizeWordSearchAudienceType(value: string): WordSearchAudienceType {
  return (QUIZ_AUDIENCE_TYPE as readonly string[]).includes(value)
    ? (value as WordSearchAudienceType)
    : "all";
}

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
  (t) => [orgIsolation(),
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

// RM-10 (Q-59): "collecting" — participants submit words before the grid exists (word_source
// "collect"); closing the collection generates the grid and moves the puzzle to "draft".
export const WORDSEARCH_STATUS = ["collecting", "draft", "published", "closed"] as const;

export const WORDSEARCH_WORD_SOURCE = ["bank", "collect"] as const;
export type WordSearchWordSource = (typeof WORDSEARCH_WORD_SOURCE)[number];

export const WORDSEARCH_SUBMISSION_STATUS = ["pending", "approved", "rejected"] as const;
export type WordSearchSubmissionStatus = (typeof WORDSEARCH_SUBMISSION_STATUS)[number];

// RM-08 (U-16): "race" — a word belongs to whoever finds it first (one claim per placement,
// enforced by wordsearch_found_words_race_claim_uniq); score = claimed words. Chosen at create.
export const WORDSEARCH_MODE = ["classic", "race"] as const;
export type WordSearchMode = (typeof WORDSEARCH_MODE)[number];
export type WordSearchStatus = (typeof WORDSEARCH_STATUS)[number];

export const WORDSEARCH_STATUS_LABELS: Record<WordSearchStatus, string> = {
  collecting: "Үг цуглуулж байна",
  draft:     "Ноорог",
  published: "Нийтлэгдсэн",
  closed:    "Хаагдсан",
};

export function normalizeWordSearchStatus(value: string): WordSearchStatus {
  return (WORDSEARCH_STATUS as readonly string[]).includes(value)
    ? (value as WordSearchStatus)
    : "draft";
}

export const WORDSEARCH_MODE_LABELS: Record<WordSearchMode, string> = {
  classic: "Энгийн",
  race:    "Уралдаант",
};

export function normalizeWordSearchMode(value: string | null | undefined): WordSearchMode {
  return value === "race" ? "race" : "classic";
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
    mode:     varchar("mode", { length: 10 }).notNull().default("classic"),
    // RM-10: where the words come from; "collect" puzzles start in status "collecting" with an
    // empty grid ([]) until the admin closes the collection.
    wordSource:         varchar("word_source", { length: 10 }).notNull().default("bank"),
    collectionClosesAt: timestamp("collection_closes_at", { withTimezone: true }),
    // RM-10b: words each participant submits (min required, max allowed) — collect source only.
    collectMinWords:    integer("collect_min_words").notNull().default(3),
    collectMaxWords:    integer("collect_max_words").notNull().default(5),
    // Оролцогчийн зорилт (targeting) — crossword_targets-ийн загвартай ижил. Одоо байгаа
    // мөрүүд DEFAULT 'all'-аар автоматаар "Бүх ажилтан" болно (өмнөх зан төлөвтэй тэнцүү).
    audienceType: varchar("audience_type", { length: 20 }).notNull().default("all"),
    // Бүрэн дүүргэсэн matrix (үгийн үсэг + filler хоёуланг агуулна) — crossword-оос ялгаатай
    // нь word search-д ямагт бүрэн дүүргэгддэг тул NOT NULL.
    gridLetters: jsonb("grid_letters").$type<string[][]>().notNull(),
    // БҮРТГЭЛИЙН цонх (тоглох цонх БИШ!) — crossword-ийн registration_opens_at/closes_at-тай
    // ЯГ ижил семантик (src/lib/wordsearch/phase.ts). Хоёулаа nullable — хугацаа сонгохгүйгээр
    // зөвхөн гараар ("Тоглолт эхлүүлэх"/"Хаах") удирдах боломжтой байх ёстой тул.
    registrationOpensAt:  timestamp("registration_opens_at",  { withTimezone: true }),
    registrationClosesAt: timestamp("registration_closes_at", { withTimezone: true }),
    createdBy: uuid("created_by").notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("wordsearch_puzzles_org_idx").on(t.organizationId),
    index("wordsearch_puzzles_org_status_idx").on(t.organizationId, t.status),
    statusCheck("wordsearch_puzzles_status_check", t.status, WORDSEARCH_STATUS),
    statusCheck("wordsearch_puzzles_mode_check", t.mode, WORDSEARCH_MODE),
    statusCheck("wordsearch_puzzles_word_source_check", t.wordSource, WORDSEARCH_WORD_SOURCE),
    check("wordsearch_puzzles_collect_words_range", sql`${t.collectMinWords} >= 1 AND ${t.collectMaxWords} <= 10 AND ${t.collectMinWords} <= ${t.collectMaxWords}`),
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
  (t) => [orgIsolation(),
    unique("wordsearch_placements_puzzle_word_uniq").on(t.puzzleId, t.wordId),
    index("wordsearch_placements_puzzle_idx").on(t.puzzleId),
  ],
);

export type WordSearchPlacement    = typeof wordsearchPlacements.$inferSelect;
export type NewWordSearchPlacement = typeof wordsearchPlacements.$inferInsert;

// ── wordsearch_targets — pre-expanded user snapshot ───────────────
// crossword_targets-ийн бүтцийг яг дахин ашигласан. audienceType="all" үед энэ хүснэгтэд
// мөр ХАДГАЛАГДАХГҮЙ — src/lib/wordsearch/audience.ts "all"-ийг ДИНАМИКААР (org-ийн бүх
// идэвхтэй хэрэглэгч) тооцоолно, snapshot-ын статик асуудлаас сэргийлнэ.

export const wordsearchTargets = pgTable(
  "wordsearch_targets",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    puzzleId:       uuid("puzzle_id").notNull()
      .references(() => wordsearchPuzzles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
  },
  (t) => [orgIsolation(),
    // Тусдаа index шаардлагагүй — доорх UNIQUE (puzzleId, userId) аль хэдийн энэ
    // хосолмолын индексийг агуулна.
    unique("wordsearch_targets_puzzle_user_uniq").on(t.puzzleId, t.userId),
    index("wordsearch_targets_user_idx").on(t.userId),
  ],
);

export type WordSearchTarget    = typeof wordsearchTargets.$inferSelect;
export type NewWordSearchTarget = typeof wordsearchTargets.$inferInsert;

// ── wordsearch_participants — бүртгэлийн үе шатанд "Нэгдэх" дарсан хэрэглэгч ──────
// Зөвхөн INSERT (onConflictDoNothing) — crossword_participants-тай адил write-once
// (update/delete action байхгүй), тиймээс startWordSearchAttempt дахин join шалгахгүй.

export const wordsearchParticipants = pgTable(
  "wordsearch_participants",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    puzzleId:       uuid("puzzle_id").notNull()
      .references(() => wordsearchPuzzles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    joinedAt: timestamp("joined_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("wordsearch_participants_puzzle_idx").on(t.puzzleId),
    unique("wordsearch_participants_puzzle_user_uniq").on(t.puzzleId, t.userId),
    index("wordsearch_participants_user_idx").on(t.userId),
  ],
);

export type WordSearchParticipant    = typeof wordsearchParticipants.$inferSelect;
export type NewWordSearchParticipant = typeof wordsearchParticipants.$inferInsert;

// ── wordsearch_attempts ───────────────────────────────────────────
// Тоглогчийн 1 удаагийн оролдлого. UNIQUE(puzzleId, userId): хэрэглэгч тухайн puzzle-ийг
// зөвхөн НЭГ УДАА тоглоно. Crossword-оос ялгаатай: found_words_count нь findWord дуудагдах
// БҮР шууд DB-д бичигдэж явдаг тул (progress хэзээ ч алдагдахгүй) draft/autosave snapshot
// огт хэрэггүй.

export const WORDSEARCH_ATTEMPT_STATUS = ["in_progress", "submitted"] as const;
export type WordSearchAttemptStatus = (typeof WORDSEARCH_ATTEMPT_STATUS)[number];

export const wordsearchAttempts = pgTable(
  "wordsearch_attempts",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    puzzleId:       uuid("puzzle_id").notNull()
      .references(() => wordsearchPuzzles.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    userId:         uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    startedAt:       timestamp("started_at", { withTimezone: true }).notNull().defaultNow(),
    submittedAt:     timestamp("submitted_at", { withTimezone: true }),
    score:           integer("score").notNull().default(0),
    foundWordsCount: integer("found_words_count").notNull().default(0),
    totalWordsCount: integer("total_words_count").notNull().default(0),
    status:          varchar("status", { length: 20 }).notNull().default("in_progress"),
    // Хэрэглэгч ӨӨРӨӨ илгээгээгүй, admin "Хаах" дарахад одоо байгаа found_words_count-оор
    // сервер албадан дуусгасан эсэх — тайланд (хугацааны дундаж гажуудуулахгүй) ялгах,
    // мэдэгдэл илгээхэд ашиглана (crossword-ийн auto_finished-тэй ижил зорилготой).
    autoFinished:    boolean("auto_finished").notNull().default(false),
  },
  (t) => [orgIsolation(),
    unique("wordsearch_attempts_puzzle_user_uniq").on(t.puzzleId, t.userId),
    index("wordsearch_attempts_org_user_idx").on(t.organizationId, t.userId),
    index("wordsearch_attempts_user_idx").on(t.userId),
    statusCheck("wordsearch_attempts_status_check", t.status, WORDSEARCH_ATTEMPT_STATUS),
  ],
);

export type WordSearchAttempt    = typeof wordsearchAttempts.$inferSelect;
export type NewWordSearchAttempt = typeof wordsearchAttempts.$inferInsert;

// ── wordsearch_found_words ────────────────────────────────────────
// Оролдлого тус бүрийн ОЛСОН үг бүрийн мөр — findWord match олоход шууд бичигдэнэ.
// UNIQUE(attemptId, placementId): "аль хэдийн олдсон" давхардлаас DB талаас хамгаална
// (findWord-ийн onConflictDoNothing + нөхцөлт found_words_count+1 логиктой хосолж ажиллана).

export const wordsearchFoundWords = pgTable(
  "wordsearch_found_words",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    attemptId:      uuid("attempt_id").notNull()
      .references(() => wordsearchAttempts.id, { onDelete: "cascade" }),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    placementId:    uuid("placement_id").notNull()
      .references(() => wordsearchPlacements.id, { onDelete: "restrict" }),
    foundAt: timestamp("found_at", { withTimezone: true }).notNull().defaultNow(),
    // RM-08: a race-mode find. At most one per placement (partial unique index) — the first
    // INSERT wins, a concurrent one conflicts and the word counts as taken by the winner.
    raceClaim: boolean("race_claim").notNull().default(false),
  },
  (t) => [orgIsolation(),
    unique("wordsearch_found_words_attempt_placement_uniq").on(t.attemptId, t.placementId),
    index("wordsearch_found_words_placement_idx").on(t.placementId),
    uniqueIndex("wordsearch_found_words_race_claim_uniq").on(t.placementId).where(sql`${t.raceClaim}`),
  ],
);

export type WordSearchFoundWord    = typeof wordsearchFoundWords.$inferSelect;
export type NewWordSearchFoundWord = typeof wordsearchFoundWords.$inferInsert;

// ── wordsearch_submissions (RM-10 / Q-59) ─────────────────────────
// Words a participant proposes while the puzzle is "collecting" (3–5 per person). The admin
// approves or rejects each; approved words go into the word bank when the grid is generated.
// The author is visible to the admin only — never in reports or to players.
export const wordsearchSubmissions = pgTable(
  "wordsearch_submissions",
  {
    id:             uuid("id").primaryKey().defaultRandom(),
    organizationId: uuid("organization_id").notNull()
      .references(() => organizations.id, { onDelete: "cascade" }),
    puzzleId: uuid("puzzle_id").notNull()
      .references(() => wordsearchPuzzles.id, { onDelete: "cascade" }),
    userId:   uuid("user_id").notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    word:           varchar("word", { length: 255 }).notNull(),
    wordNormalized: varchar("word_normalized", { length: 255 }).notNull(),
    status:     varchar("status", { length: 10 }).notNull().default("pending"),
    reviewedBy: uuid("reviewed_by").references(() => users.id, { onDelete: "set null" }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    createdAt:  timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [orgIsolation(),
    index("wordsearch_submissions_puzzle_idx").on(t.puzzleId, t.wordNormalized),
    unique("wordsearch_submissions_puzzle_user_word_uniq").on(t.puzzleId, t.userId, t.wordNormalized),
    statusCheck("wordsearch_submissions_status_check", t.status, WORDSEARCH_SUBMISSION_STATUS),
  ],
);

export type WordSearchSubmission    = typeof wordsearchSubmissions.$inferSelect;
export type NewWordSearchSubmission = typeof wordsearchSubmissions.$inferInsert;
