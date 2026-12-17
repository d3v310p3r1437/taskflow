/**
 * MP-01 time-clock file parsing (CSV + xlsx). Pure except `readImportGrid`, which reads the xlsx through
 * the hardened first-sheet reader (src/lib/excel/read-sheet.ts). Time-clock files carry no zone, so every
 * timestamp is Asia/Ulaanbaatar wall-clock time (UB_OFFSET).
 */
import { isValidDateStr, UB_OFFSET } from "@/lib/utils/tz";
import { readFirstSheet, isLegacyXls, type SheetCell } from "@/lib/excel/read-sheet";

export type ImportMapping = {
  deviceIdCol: number;
  dateTimeCol?: number;
  dateCol?: number;
  timeCol?: number;
  hasHeader: boolean;
};

export type ParsedRow = { deviceUserId: string; at: Date; row: number };
export type ParseError = { row: number; message: string };

export type ParsedAttendanceFile =
  | { ok: true; rows: ParsedRow[]; errors: ParseError[]; totalRows: number }
  | { ok: false; error: string };

export type ImportGrid = { ok: true; grid: SheetCell[][] } | { ok: false; error: string };

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 20_000;
const MAX_COLS = 64;

const ERR = {
  tooBig: "Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой.",
  badType: "Зөвхөн .csv эсвэл .xlsx файл оруулна уу.",
  legacyXls: "Хуучин .xls формат дэмжигдэхгүй. Excel-ээр .xlsx болгож хадгалаад дахин оруулна уу.",
  unreadable: "Файлыг уншиж чадсангүй.",
  tooLarge: "Файл хэт том эсвэл хэт олон мөртэй байна. Файлыг хуваан оруулна уу.",
  noRows: "Файлд мөр олдсонгүй.",
  badMapping: "Багана тааруулалт дутуу байна: ажилтны ID болон огноо/цаг баганыг заана уу.",
} as const;

// ── CSV ─────────────────────────────────────────────────────────────────────────────────────────

function detectDelimiter(line: string): string {
  const counts = [",", ";", "\t"].map((d) => [d, line.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

/** Minimal RFC 4180 reader: quoted fields, doubled quotes, CRLF/LF/CR rows. Linear, no regex. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  const firstLineEnd = src.search(/[\r\n]/);
  const delim = detectDelimiter(firstLineEnd === -1 ? src : src.slice(0, firstLineEnd));
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"') {
        if (src[i + 1] === '"') { field += '"'; i++; } else quoted = false;
      } else field += c;
    } else if (c === '"' && field === "") quoted = true;
    else if (c === delim) { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
      if (rows.length > IMPORT_MAX_ROWS + 1) return rows;
    } else field += c;
  }
  if (field !== "" || row.length > 0) { row.push(field); rows.push(row); }
  return rows;
}

/** Reads the file into an array-of-arrays (spreadsheet row i + 1 = grid[i]). Validates type + size. */
export async function readImportGrid(buf: Buffer | Uint8Array, fileName: string): Promise<ImportGrid> {
  if (buf.length > IMPORT_MAX_BYTES) return { ok: false, error: ERR.tooBig };
  if (buf.length === 0) return { ok: false, error: ERR.noRows };
  const name = fileName.toLowerCase();
  if (name.endsWith(".xlsx")) {
    // magic bytes — the extension / MIME are not trusted
    const isZip = buf[0] === 0x50 && buf[1] === 0x4b && (buf[2] === 0x03 || buf[2] === 0x05 || buf[2] === 0x07);
    if (isLegacyXls(buf)) return { ok: false, error: ERR.legacyXls };
    if (!isZip) return { ok: false, error: ERR.badType };
    const sheet = await readFirstSheet(buf, { maxRows: IMPORT_MAX_ROWS, maxCols: MAX_COLS, keepTime: true });
    if (!sheet.ok) return { ok: false, error: sheet.reason === "too-large" ? ERR.tooLarge : ERR.unreadable };
    return { ok: true, grid: sheet.rows };
  }
  if (name.endsWith(".csv")) {
    // a zip/OLE container renamed to .csv is not text
    if ((buf[0] === 0x50 && buf[1] === 0x4b) || isLegacyXls(buf)) return { ok: false, error: ERR.badType };
    if (buf.includes(0)) return { ok: false, error: ERR.badType };
    const grid = parseCsv(Buffer.from(buf).toString("utf8"));
    if (grid.length > IMPORT_MAX_ROWS) return { ok: false, error: ERR.tooLarge };
    return { ok: true, grid: grid.map((r) => r.slice(0, MAX_COLS)) };
  }
  return { ok: false, error: ERR.badType };
}

// ── Cell parsing ────────────────────────────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

function cellText(v: SheetCell | undefined): string {
  if (v === undefined || v === null) return "";
  return String(v).trim();
}

function validTime(h: number, mi: number, s: number): boolean {
  return h >= 0 && h < 24 && mi >= 0 && mi < 60 && s >= 0 && s < 60;
}

/** "HH:mm[:ss]" → "HH:mm:ss", or null. */
function parseTime(raw: string): string | null {
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/.exec(raw);
  if (!m) return null;
  const [h, mi, s] = [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
  return validTime(h, mi, s) ? `${pad(h)}:${pad(mi)}:${pad(s)}` : null;
}

/** "yyyy-MM-dd" | "yyyy/MM/dd" | "dd.MM.yyyy" (+ optional time) → { date, time? }, or null. */
function parseDateTimeText(raw: string): { date: string; time?: string } | null {
  const m =
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})(?:[T\s]+(.+))?$/.exec(raw) ??
    null;
  let y: number, mo: number, d: number, rest: string | undefined;
  if (m) { [y, mo, d, rest] = [Number(m[1]), Number(m[2]), Number(m[3]), m[4]]; }
  else {
    const m2 = /^(\d{1,2})[./-](\d{1,2})[./-](\d{4})(?:[T\s]+(.+))?$/.exec(raw);
    if (!m2) return null;
    [d, mo, y, rest] = [Number(m2[1]), Number(m2[2]), Number(m2[3]), m2[4]];
  }
  const date = `${y}-${pad(mo)}-${pad(d)}`;
  if (!isValidDateStr(date)) return null;
  if (rest === undefined) return { date };
  const time = parseTime(rest.trim());
  return time ? { date, time } : null;
}

/** Excel serial day number (1900 system) → wall-clock { date, time }. */
function fromSerial(n: number): { date: string; time: string } | null {
  if (!Number.isFinite(n) || n < 1 || n > 2_958_465) return null;
  const ms = Math.round((n - 25569) * 86_400_000);
  const iso = new Date(ms).toISOString();
  return { date: iso.slice(0, 10), time: iso.slice(11, 19) };
}

function toInstant(date: string, time: string): Date {
  return new Date(`${date}T${time}${UB_OFFSET}`);
}

function parseWhen(row: SheetCell[], mapping: ImportMapping): Date | string {
  const get = (i: number | undefined) => (i === undefined ? undefined : row[i]);
  const isSerial = (v: SheetCell | undefined): v is number => typeof v === "number";
  const bad = "Огноо/цаг уншиж чадсангүй";

  if (mapping.dateTimeCol !== undefined) {
    const v = get(mapping.dateTimeCol);
    if (isSerial(v)) {
      const s = fromSerial(v);
      return s ? toInstant(s.date, s.time) : bad;
    }
    const p = parseDateTimeText(cellText(v));
    if (!p) return bad;
    if (!p.time) return "Цаг олдсонгүй (огноо ба цаг хамт байх ёстой)";
    return toInstant(p.date, p.time);
  }

  const dv = get(mapping.dateCol);
  const tv = get(mapping.timeCol);
  let date: string | undefined;
  let time: string | undefined;
  if (isSerial(dv)) date = fromSerial(dv)?.date;
  else {
    const p = parseDateTimeText(cellText(dv));
    date = p?.date;
    if (p?.time) time = p.time; // a "date" column that also holds the time is used when no time column parses
  }
  if (!date) return "Огноо уншиж чадсангүй";
  if (isSerial(tv)) {
    // time as fraction of a day
    if (tv >= 0 && tv < 1) {
      const secs = Math.round(tv * 86_400);
      time = `${pad(Math.floor(secs / 3600) % 24)}:${pad(Math.floor((secs % 3600) / 60))}:${pad(secs % 60)}`;
    } else time = undefined;
  } else {
    const t = parseTime(cellText(tv));
    if (t) time = t;
    else if (cellText(tv) !== "" || !time) return "Цаг уншиж чадсангүй";
  }
  if (!time) return "Цаг уншиж чадсангүй";
  return toInstant(date, time);
}

export function isValidMapping(m: ImportMapping): boolean {
  const col = (n: number | undefined) => n === undefined || (Number.isInteger(n) && n >= 0 && n < MAX_COLS);
  if (!col(m.deviceIdCol) || !col(m.dateTimeCol) || !col(m.dateCol) || !col(m.timeCol)) return false;
  return m.dateTimeCol !== undefined || (m.dateCol !== undefined && m.timeCol !== undefined);
}

/** Pure: grid rows → punches + per-row errors. Blank rows are skipped silently. */
export function parseAttendanceRows(
  grid: SheetCell[][],
  mapping: ImportMapping,
): { rows: ParsedRow[]; errors: ParseError[]; totalRows: number } {
  const rows: ParsedRow[] = [];
  const errors: ParseError[] = [];
  let totalRows = 0;
  for (let i = mapping.hasHeader ? 1 : 0; i < grid.length; i++) {
    const r = grid[i] ?? [];
    if (r.every((c) => cellText(c) === "")) continue;
    totalRows++;
    const rowNo = i + 1;
    const idCell = r[mapping.deviceIdCol];
    const deviceUserId = typeof idCell === "number" ? String(Math.trunc(idCell)) : cellText(idCell);
    if (!deviceUserId) { errors.push({ row: rowNo, message: "Төхөөрөмжийн ID хоосон байна" }); continue; }
    if (deviceUserId.length > 64) { errors.push({ row: rowNo, message: "Төхөөрөмжийн ID хэт урт байна" }); continue; }
    const when = parseWhen(r, mapping);
    if (typeof when === "string") { errors.push({ row: rowNo, message: when }); continue; }
    rows.push({ deviceUserId, at: when, row: rowNo });
  }
  return { rows, errors, totalRows };
}

/** Whole pipeline: validate → read → parse. */
export async function parseAttendanceFile(
  buf: Buffer | Uint8Array,
  fileName: string,
  mapping: ImportMapping,
): Promise<ParsedAttendanceFile> {
  if (!isValidMapping(mapping)) return { ok: false, error: ERR.badMapping };
  const g = await readImportGrid(buf, fileName);
  if (!g.ok) return g;
  const parsed = parseAttendanceRows(g.grid, mapping);
  if (parsed.totalRows === 0) return { ok: false, error: ERR.noRows };
  return { ok: true, ...parsed };
}

// ── Header guessing ─────────────────────────────────────────────────────────────────────────────

const norm = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

/** Suggests a mapping from a header row (ZKTeco-like "AC-No." / "Time", or Mongolian headers). */
export function guessMapping(headerRow: string[]): ImportMapping | null {
  const h = headerRow.map((c) => norm(String(c ?? "")));
  const find = (...tests: RegExp[]): number | undefined => {
    for (const t of tests) {
      const i = h.findIndex((c) => t.test(c));
      if (i !== -1) return i;
    }
    return undefined;
  };
  const deviceIdCol = find(
    /^ac[-\s]?no\.?$/, /^user\s*id$/, /^userid$/, /^badge/, /^employee\s*(id|no)/, /^emp\.?\s*(id|no)/,
    /ажилтны\s*(id|дугаар|код)/, /төхөөрөмж/, /^id$/, /^no\.?$/,
  );
  if (deviceIdCol === undefined) return null;
  const dateTimeCol = find(/date\s*\/?\s*time/, /datetime/, /огноо\s*,?\s*цаг/, /огноо\s*цаг/);
  if (dateTimeCol !== undefined) return { deviceIdCol, dateTimeCol, hasHeader: true };
  const dateCol = find(/^date$/, /^огноо$/, /^day$/);
  const timeCol = find(/^time$/, /^цаг$/, /^check\s*time$/);
  if (dateCol !== undefined && timeCol !== undefined) return { deviceIdCol, dateCol, timeCol, hasHeader: true };
  // ZKTeco exports one "Time" column holding the full date + time
  if (timeCol !== undefined) return { deviceIdCol, dateTimeCol: timeCol, hasHeader: true };
  if (dateCol !== undefined) return { deviceIdCol, dateTimeCol: dateCol, hasHeader: true };
  return null;
}
