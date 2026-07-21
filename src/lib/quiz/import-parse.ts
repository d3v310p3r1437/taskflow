// Pure parse + validate logic for Excel question import.
// No DB / xlsx-lib dependency — takes an already-read array-of-arrays (AoA) so it
// can be unit-tested and reused by both preview and commit server actions.

import { QUIZ_DIFFICULTY_POINTS, type QuizDifficulty } from "@/db/schema/quiz";

export const IMPORT_MAX_ROWS        = 500;
export const IMPORT_MAX_ANSWERS     = 6;
export const IMPORT_MIN_ANSWERS     = 2;
export const IMPORT_MAX_QUESTION    = 2000;
export const IMPORT_MAX_ANSWER      = 1000;
export const IMPORT_MAX_EXPLANATION = 2000;
export const IMPORT_MAX_CATEGORY    = 255;
// Cap the number of errors carried in the preview payload (bound the response size).
export const IMPORT_MAX_ERRORS      = 200;

// Хүндрэлийн нэрийн хувилбарууд (Монгол + англи, том/жижиг үсэг хамаагүй).
const DIFFICULTY_ALIASES: Record<string, QuizDifficulty> = {
  "амархан": "easy",   "хялбар": "easy",   "easy":   "easy",
  "дунд":    "medium", "medium": "medium",
  "хэцүү":   "hard",   "хүнд":   "hard",   "hard":   "hard",
};

export type ParsedAnswer = { text: string; isCorrect: boolean };

export type ParsedRow = {
  rowNo:        number;         // 1-indexed spreadsheet row (header = row 1)
  categoryName: string;
  categoryId:   string | null;  // resolved when the category already exists; null → to be created
  text:         string;
  difficulty:   QuizDifficulty;
  points:       number;
  explanation:  string | null;
  answers:      ParsedAnswer[];
};

export type RowError = { rowNo: number; reason: string };

export type ParseResult = {
  totalRows:        number;        // non-empty data rows encountered
  rows:             ParsedRow[];   // valid rows ready to insert
  errors:           RowError[];
  newCategoryNames: string[];      // distinct names to auto-create (original casing, deduped)
  duplicateCount:   number;        // valid rows whose text already exists in the bank (warning only)
  fileError?:       string;        // header/structure problem — nothing can be parsed
};

export type ParseOptions = {
  // lowercased-trimmed category name → { id, name }
  categoriesByName: Map<string, { id: string; name: string }>;
  autoCreate:       boolean;
  // lowercased-trimmed existing question texts (for the duplicate warning)
  existingTexts:    Set<string>;
};

function cell(row: unknown[], idx: number | undefined): string {
  if (idx === undefined || idx < 0) return "";
  const v = row[idx];
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, "");
}

type ColumnMap = {
  category?:    number;
  text?:        number;
  difficulty?:  number;
  explanation?: number;
  correct?:     number;
  answers:      (number | undefined)[]; // index 0 = Хариулт1 … index 5 = Хариулт6
};

function buildColumnMap(header: unknown[]): ColumnMap {
  const map: ColumnMap = { answers: new Array(IMPORT_MAX_ANSWERS).fill(undefined) };
  for (let i = 0; i < header.length; i++) {
    const raw = header[i];
    if (raw === null || raw === undefined) continue;
    const h = normalizeHeader(String(raw));
    if (h === "ангилал" || h === "category")      { map.category    = i; continue; }
    if (h === "асуулт"  || h === "question")      { map.text        = i; continue; }
    if (h === "хүндрэл" || h === "difficulty")    { map.difficulty  = i; continue; }
    if (h === "тайлбар" || h === "explanation")   { map.explanation = i; continue; }
    if (h === "зөвдугаар" || h === "зөв" || h === "зөвхариулт" || h === "correct") {
      map.correct = i; continue;
    }
    const am = /^(?:хариулт|answer)([1-6])$/.exec(h);
    if (am) map.answers[Number(am[1]) - 1] = i;
  }
  return map;
}

/** Validate a single data row into a ParsedRow or a reason string. */
function parseRow(
  row: unknown[],
  rowNo: number,
  cols: ColumnMap,
  opts: ParseOptions,
  pendingCategories: Map<string, string>, // lowercased name → original casing (to-create)
): ParsedRow | { reason: string } {
  // Category
  const categoryName = cell(row, cols.category);
  if (!categoryName) return { reason: "Ангилал хоосон байна." };
  if (categoryName.length > IMPORT_MAX_CATEGORY)
    return { reason: `Ангиллын нэр хэт урт (${IMPORT_MAX_CATEGORY} тэмдэгтээс хэтэрсэн).` };

  const catKey   = categoryName.toLowerCase();
  const existing = opts.categoriesByName.get(catKey);
  let categoryId: string | null;
  if (existing) {
    categoryId = existing.id;
  } else if (opts.autoCreate) {
    categoryId = null;
    if (!pendingCategories.has(catKey)) pendingCategories.set(catKey, categoryName);
  } else {
    return { reason: `Ангилал олдсонгүй: "${categoryName}".` };
  }

  // Question text
  const text = cell(row, cols.text);
  if (!text) return { reason: "Асуулт хоосон байна." };
  if (text.length > IMPORT_MAX_QUESTION)
    return { reason: `Асуултын урт ${IMPORT_MAX_QUESTION} тэмдэгтээс хэтэрсэн.` };

  // Difficulty → points (server-derived, never trusts the sheet)
  const diffRaw = cell(row, cols.difficulty).toLowerCase();
  const difficulty = DIFFICULTY_ALIASES[diffRaw];
  if (!difficulty)
    return { reason: `Хүндрэл буруу: "${cell(row, cols.difficulty)}" (амархан/дунд/хэцүү).` };
  const points = QUIZ_DIFFICULTY_POINTS[difficulty];

  // Explanation (optional)
  const explanationRaw = cell(row, cols.explanation);
  if (explanationRaw.length > IMPORT_MAX_EXPLANATION)
    return { reason: `Тайлбарын урт ${IMPORT_MAX_EXPLANATION} тэмдэгтээс хэтэрсэн.` };
  const explanation = explanationRaw || null;

  // Answers — keep original column number so "Зөв дугаар" can point at gapped columns
  const rawAnswers: { col: number; text: string }[] = [];
  for (let i = 0; i < IMPORT_MAX_ANSWERS; i++) {
    const t = cell(row, cols.answers[i]);
    if (!t) continue;
    if (t.length > IMPORT_MAX_ANSWER)
      return { reason: `${i + 1}. хариултын урт ${IMPORT_MAX_ANSWER} тэмдэгтээс хэтэрсэн.` };
    rawAnswers.push({ col: i + 1, text: t });
  }
  if (rawAnswers.length < IMPORT_MIN_ANSWERS)
    return { reason: `Хамгийн багадаа ${IMPORT_MIN_ANSWERS} хариулт оруулна уу.` };
  if (rawAnswers.length > IMPORT_MAX_ANSWERS)
    return { reason: `Хамгийн ихдээ ${IMPORT_MAX_ANSWERS} хариулт оруулна уу.` };

  // Correct number
  const correctRaw = cell(row, cols.correct);
  if (!correctRaw) return { reason: "Зөв дугаар хоосон байна." };
  const correctNo = Number(correctRaw);
  if (!Number.isInteger(correctNo) || correctNo < 1 || correctNo > IMPORT_MAX_ANSWERS)
    return { reason: `Зөв дугаар 1–${IMPORT_MAX_ANSWERS} хооронд байх ёстой.` };
  const correctCol = rawAnswers.find((a) => a.col === correctNo);
  if (!correctCol) return { reason: `Зөв дугаар (${correctNo})-т заасан хариулт хоосон байна.` };

  const answers: ParsedAnswer[] = rawAnswers.map((a) => ({
    text: a.text, isCorrect: a.col === correctNo,
  }));

  return { rowNo, categoryName, categoryId, text, difficulty, points, explanation, answers };
}

/** Parse the whole sheet (array-of-arrays, first row = header). */
export function parseQuizWorkbook(aoa: unknown[][], opts: ParseOptions): ParseResult {
  const rows:   ParsedRow[] = [];
  const errors: RowError[]  = [];
  let totalRows      = 0;
  let duplicateCount = 0;

  // Find header row (first non-empty row).
  const headerIdx = aoa.findIndex((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""));
  if (headerIdx === -1)
    return { totalRows: 0, rows, errors, newCategoryNames: [], duplicateCount: 0, fileError: "Файл хоосон байна." };

  const cols = buildColumnMap(aoa[headerIdx]);
  const missing: string[] = [];
  if (cols.category === undefined)   missing.push("Ангилал");
  if (cols.text === undefined)       missing.push("Асуулт");
  if (cols.correct === undefined)    missing.push("Зөв дугаар");
  if (cols.answers[0] === undefined || cols.answers[1] === undefined) missing.push("Хариулт1, Хариулт2");
  if (missing.length > 0)
    return {
      totalRows: 0, rows, errors, newCategoryNames: [], duplicateCount: 0,
      fileError: `Толгойн багана дутуу байна: ${missing.join(", ")}. Загвар файлыг ашиглана уу.`,
    };

  const pendingCategories = new Map<string, string>();

  for (let i = headerIdx + 1; i < aoa.length; i++) {
    const row = aoa[i];
    // Skip fully-empty rows silently.
    if (!row || !row.some((c) => c !== null && c !== undefined && String(c).trim() !== "")) continue;
    totalRows++;
    const rowNo = i + 1; // 1-indexed spreadsheet row number for user-facing messages

    // Bound work + payload: once past the limit, record one overflow error and stop.
    // totalRows stays > IMPORT_MAX_ROWS so the commit action rejects the whole file.
    if (totalRows > IMPORT_MAX_ROWS) {
      errors.push({ rowNo, reason: `Мөрийн тоо ${IMPORT_MAX_ROWS}-аас хэтэрсэн. Файлыг хуваан импортлоно уу.` });
      break;
    }

    const res = parseRow(row, rowNo, cols, opts, pendingCategories);
    if ("reason" in res) {
      errors.push({ rowNo, reason: res.reason });
      continue;
    }
    if (opts.existingTexts.has(res.text.toLowerCase())) duplicateCount++;
    rows.push(res);
  }

  return {
    totalRows,
    rows,
    errors,
    newCategoryNames: [...pendingCategories.values()],
    duplicateCount,
  };
}
