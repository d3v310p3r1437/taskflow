// Pure parse + validate logic for crossword Excel question import.
// No DB / xlsx-lib dependency — takes an already-read array-of-arrays (AoA) so it
// can be unit-tested and reused by both preview and commit server actions.
// Only 2 columns: Асуулт (question) + Хариулт (answer). Ангилал багана байхгүй —
// файлд ийм нэртэй нэмэлт багана байсан ч танигдахгүй тул зүгээр үл тоомсорлогдоно.

import { validateAnswer } from "./normalize";

export const IMPORT_MAX_ROWS       = 500;
export const IMPORT_MAX_QUESTION   = 2000;
export const IMPORT_MAX_ANSWER     = 255;
// Cap the number of errors carried in the preview payload (bound the response size).
export const IMPORT_MAX_ERRORS     = 200;

export type ParsedRow = {
  rowNo:            number;  // 1-indexed spreadsheet row (header = row 1)
  question:         string;
  answer:           string;  // эх (зайтай)
  answerNormalized: string;
};

export type RowError = { rowNo: number; reason: string };

export type ParseResult = {
  totalRows:            number;      // non-empty data rows encountered
  rows:                 ParsedRow[]; // valid rows ready to insert
  errors:               RowError[];
  duplicateInBankCount: number;      // valid rows whose answerNormalized already exists in the org's bank (warning only)
  duplicateInFileCount: number;      // valid rows whose answerNormalized repeats an earlier row IN THIS FILE (warning only)
  fileError?:           string;      // header/structure problem — nothing can be parsed
};

export type ParseOptions = {
  // normalized-answer set already in the org's bank (for the duplicate warning)
  existingNormalizedAnswers: Set<string>;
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
  question?: number;
  answer?:   number;
};

function buildColumnMap(header: unknown[]): ColumnMap {
  const map: ColumnMap = {};
  for (let i = 0; i < header.length; i++) {
    const raw = header[i];
    if (raw === null || raw === undefined) continue;
    const h = normalizeHeader(String(raw));
    if (h === "асуулт" || h === "question") { map.question = i; continue; }
    if (h === "хариулт" || h === "answer")  { map.answer   = i; continue; }
    // Бусад багана (ж: "Ангилал") зориудаар танигдахгүй — үл тоомсорлогдоно.
  }
  return map;
}

/** Validate a single data row into a ParsedRow or a reason string. */
function parseRow(row: unknown[], rowNo: number, cols: ColumnMap): ParsedRow | { reason: string } {
  const question = cell(row, cols.question);
  if (!question) return { reason: "Асуулт хоосон байна." };
  if (question.length > IMPORT_MAX_QUESTION)
    return { reason: `Асуултын урт ${IMPORT_MAX_QUESTION} тэмдэгтээс хэтэрсэн.` };

  const answerRaw = cell(row, cols.answer);
  if (answerRaw.length > IMPORT_MAX_ANSWER)
    return { reason: `Хариултын урт ${IMPORT_MAX_ANSWER} тэмдэгтээс хэтэрсэн.` };

  const validation = validateAnswer(answerRaw);
  if (!validation.ok) return { reason: validation.reason };

  return { rowNo, question, answer: answerRaw.trim(), answerNormalized: validation.normalized };
}

/** Parse the whole sheet (array-of-arrays, first row = header). */
export function parseCrosswordWorkbook(aoa: unknown[][], opts: ParseOptions): ParseResult {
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
  if (cols.question === undefined) missing.push("Асуулт");
  if (cols.answer === undefined)   missing.push("Хариулт");
  if (missing.length > 0)
    return {
      totalRows: 0, rows, errors, duplicateInBankCount: 0, duplicateInFileCount: 0,
      fileError: `Толгойн багана дутуу байна: ${missing.join(", ")}. Загвар файлыг ашиглана уу.`,
    };

  // Файл доторх давхардлыг санд аль хэдийн байгаагаас ЯЛГАЖ тоолохын тулд хоёр
  // тусдаа багц ашиглана (opts.existingNormalizedAnswers-ийг өөрчлөхгүй).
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
    if (opts.existingNormalizedAnswers.has(res.answerNormalized)) {
      duplicateInBankCount++;
    } else if (seenInFile.has(res.answerNormalized)) {
      duplicateInFileCount++;
    } else {
      seenInFile.add(res.answerNormalized);
    }
    rows.push(res);
  }

  return { totalRows, rows, errors, duplicateInBankCount, duplicateInFileCount };
}
