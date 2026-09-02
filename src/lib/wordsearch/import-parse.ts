// Pure parse + validate logic for wordsearch Excel word import.
// No DB / xlsx-lib dependency — takes an already-read array-of-arrays (AoA) so it
// can be unit-tested and reused by both preview and commit server actions.
// 3 columns: Ангилал (category) + Хэл (language) + Үг (word).

import { validateWord, canonicalizeCategory } from "./normalize";
import type { WordSearchLanguage } from "@/db/schema/wordsearch";

export const IMPORT_MAX_ROWS     = 500;
export const IMPORT_MAX_CATEGORY = 100;
export const IMPORT_MAX_WORD     = 255;
// Cap the number of errors carried in the preview payload (bound the response size).
export const IMPORT_MAX_ERRORS   = 200;

export type ParsedRow = {
  rowNo:            number;  // 1-indexed spreadsheet row (header = row 1)
  category:         string;
  language:         WordSearchLanguage;
  word:             string;  // эх (зайтай)
  wordNormalized:   string;
};

export type RowError = { rowNo: number; reason: string };

export type ParseResult = {
  totalRows:            number;      // non-empty data rows encountered
  rows:                 ParsedRow[]; // valid rows ready to insert
  errors:               RowError[];
  duplicateInBankCount: number;      // valid rows whose (category,language,wordNormalized) already exists in the org's bank (warning only)
  duplicateInFileCount: number;      // valid rows whose (category,language,wordNormalized) repeats an earlier row IN THIS FILE (warning only)
  fileError?:           string;      // header/structure problem — nothing can be parsed
};

export type ParseOptions = {
  // (category|language|wordNormalized) keys already in the org's bank (for the duplicate warning)
  existingKeys: Set<string>;
};

// Ангиллын том/жижиг үсгийн ялгааг үл тоомсорлож харьцуулна (DB-ийн UNIQUE constraint
// нь литерал утгаар хатуу боловч энэ dupKey нь зөвхөн ЗӨӨЛӨН анхааруулга — "Нийслэл" ба
// "нийслэл"-ийг ижил гэж үзэж давхардлыг илүү зөв мэдэгдэнэ).
export function dupKey(category: string, language: string, wordNormalized: string): string {
  const cat = canonicalizeCategory(category).toLocaleLowerCase("mn");
  return `${cat}${language}${wordNormalized}`;
}

function cell(row: unknown[], idx: number | undefined): string {
  if (idx === undefined || idx < 0) return "";
  const v = row[idx];
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function normalizeHeader(h: string): string {
  return h.trim().toLowerCase().replace(/\s+/g, "");
}

function parseLanguage(raw: string): WordSearchLanguage | null {
  const v = raw.trim().toLowerCase();
  if (v === "mn" || v === "монгол") return "mn";
  if (v === "en" || v === "англи")  return "en";
  return null;
}

type ColumnMap = {
  category?: number;
  language?: number;
  word?:     number;
};

function buildColumnMap(header: unknown[]): ColumnMap {
  const map: ColumnMap = {};
  for (let i = 0; i < header.length; i++) {
    const raw = header[i];
    if (raw === null || raw === undefined) continue;
    const h = normalizeHeader(String(raw));
    if (h === "ангилал" || h === "category") { map.category = i; continue; }
    if (h === "хэл" || h === "language")     { map.language = i; continue; }
    if (h === "үг" || h === "word")          { map.word     = i; continue; }
  }
  return map;
}

/** Validate a single data row into a ParsedRow or a reason string. */
function parseRow(row: unknown[], rowNo: number, cols: ColumnMap): ParsedRow | { reason: string } {
  const categoryRaw = cell(row, cols.category);
  if (!categoryRaw) return { reason: "Ангилал хоосон байна." };
  const category = canonicalizeCategory(categoryRaw);
  if (category.length > IMPORT_MAX_CATEGORY)
    return { reason: `Ангиллын урт ${IMPORT_MAX_CATEGORY} тэмдэгтээс хэтэрсэн.` };

  const languageRaw = cell(row, cols.language);
  if (!languageRaw) return { reason: "Хэл хоосон байна." };
  const language = parseLanguage(languageRaw);
  if (!language) return { reason: `Хэл танигдсангүй: "${languageRaw}" (mn/Монгол эсвэл en/Англи байх ёстой).` };

  const wordRaw = cell(row, cols.word);
  if (wordRaw.length > IMPORT_MAX_WORD)
    return { reason: `Үгийн урт ${IMPORT_MAX_WORD} тэмдэгтээс хэтэрсэн.` };

  const validation = validateWord(wordRaw, language);
  if (!validation.ok) return { reason: validation.reason };

  return { rowNo, category, language, word: wordRaw.trim(), wordNormalized: validation.normalized };
}

/** Parse the whole sheet (array-of-arrays, first row = header). */
export function parseWordSearchWorkbook(aoa: unknown[][], opts: ParseOptions): ParseResult {
  const rows:   ParsedRow[] = [];
  const errors: RowError[]  = [];
  let totalRows            = 0;
  let duplicateInBankCount = 0;
  let duplicateInFileCount = 0;

  // Find header row (first non-empty row).
  const headerIdx = aoa.findIndex((r) => r.some((c) => c !== null && c !== undefined && String(c).trim() !== ""));
  if (headerIdx === -1)
    return { totalRows: 0, rows, errors, duplicateInBankCount: 0, duplicateInFileCount: 0, fileError: "Файл хоосон байна." };

  const cols = buildColumnMap(aoa[headerIdx]);
  const missing: string[] = [];
  if (cols.category === undefined) missing.push("Ангилал");
  if (cols.language === undefined) missing.push("Хэл");
  if (cols.word === undefined)     missing.push("Үг");
  if (missing.length > 0)
    return {
      totalRows: 0, rows, errors, duplicateInBankCount: 0, duplicateInFileCount: 0,
      fileError: `Толгойн багана дутуу байна: ${missing.join(", ")}. Загвар файлыг ашиглана уу.`,
    };

  // Файл доторх давхардлыг санд аль хэдийн байгаагаас ЯЛГАЖ тоолохын тулд хоёр
  // тусдаа багц ашиглана (opts.existingKeys-ийг өөрчлөхгүй).
  const seenInFile = new Set<string>();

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

    const res = parseRow(row, rowNo, cols);
    if ("reason" in res) {
      errors.push({ rowNo, reason: res.reason });
      continue;
    }
    const key = dupKey(res.category, res.language, res.wordNormalized);
    if (opts.existingKeys.has(key)) {
      duplicateInBankCount++;
    } else if (seenInFile.has(key)) {
      duplicateInFileCount++;
    } else {
      seenInFile.add(key);
    }
    rows.push(res);
  }

  return { totalRows, rows, errors, duplicateInBankCount, duplicateInFileCount };
}
