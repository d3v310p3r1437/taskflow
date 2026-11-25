// Reads the first worksheet of an .xlsx file into an array-of-arrays using exceljs
// (DEP-004 / D-35: replaces the unmaintained `xlsx` package).
//
// Shape mirrors the old `XLSX.utils.sheet_to_json(sheet, { header: 1, defval: "" })`
// closely enough for the import parsers: aoa[i] is spreadsheet row i + 1 (column A is
// index 0), missing cells are "", blank rows are []. Cell values are primitives:
// rich text → plain text, formulas → cached result, hyperlinks → text, errors → "",
// dates → "yyyy-mm-dd".
//
// Legacy binary .xls (OLE2) is NOT supported by exceljs — callers should reject it
// with a clear message (see `isLegacyXls`).
//
// DoS hardening: exceljs expands every <mergeCell>/<dataValidation> range cell by cell
// while loading (a 6 KB file with <mergeCell ref="A1:XFD1048576"/> exhausts the heap),
// so those nodes are skipped — no caller needs them, and skipping merges also keeps
// merged "slave" cells empty like the old reader. Row/column counts are capped.

export type SheetCell = string | number | boolean;

export type ReadSheetResult =
  | { ok: true; rows: SheetCell[][] }
  | { ok: false; reason: "no-sheet" | "unreadable" | "too-large" };

export type ReadSheetOptions = {
  /** Max spreadsheet row number / <row> elements accepted (default 5 000; imports allow 500 data rows). */
  maxRows?: number;
  /** Columns beyond this are ignored (default 64; import templates use ≤ 12). */
  maxCols?: number;
};

const DEFAULT_MAX_ROWS = 5_000;
const DEFAULT_MAX_COLS = 64;
// Hard cap on <c> elements per <row> enforced by exceljs while parsing.
const MAX_CELLS_PER_ROW = 1_024;
// hyperlinks: a ranged ref is resolved per cell too; the cell keeps its display text without it.
const IGNORED_NODES = ["mergeCells", "dataValidations", "conditionalFormatting", "hyperlinks", "extLst"];

/** OLE2 compound-file signature (legacy .xls). */
export function isLegacyXls(head: Uint8Array): boolean {
  const sig = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  return head.length >= 8 && sig.every((b, i) => head[i] === b);
}

type RichTextPart = { text?: unknown };

export function normalizeCellValue(v: unknown): SheetCell {
  if (v === null || v === undefined) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) {
      return (o.richText as RichTextPart[]).map((p) => (typeof p.text === "string" ? p.text : "")).join("");
    }
    if ("error" in o) return "";
    if ("formula" in o || "sharedFormula" in o) return normalizeCellValue(o.result);
    if ("hyperlink" in o || "text" in o) return normalizeCellValue(o.text);
  }
  return "";
}

export async function readFirstSheet(
  data: ArrayBuffer | Uint8Array,
  opts: ReadSheetOptions = {},
): Promise<ReadSheetResult> {
  const maxRows = opts.maxRows ?? DEFAULT_MAX_ROWS;
  const maxCols = opts.maxCols ?? DEFAULT_MAX_COLS;
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  try {
    const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
    // exceljs' typings want a Node Buffer; a Uint8Array/ArrayBuffer is accepted at runtime
    // (JSZip underneath), which also keeps this usable in the browser.
    // maxRows/maxCols are honoured by exceljs' WorksheetXform (lib/xlsx/xform/sheet/
    // worksheet-xform.js) but missing from its typings.
    const loadOptions = { ignoreNodes: IGNORED_NODES, maxRows, maxCols: MAX_CELLS_PER_ROW };
    await wb.xlsx.load(
      buf as unknown as Parameters<typeof wb.xlsx.load>[0],
      loadOptions as Parameters<typeof wb.xlsx.load>[1],
    );
  } catch (e) {
    // exceljs: "Max row count (n) exceeded" / "Max c count (n) exceeded"
    if (e instanceof Error && /^Max \w+ count/.test(e.message)) return { ok: false, reason: "too-large" };
    return { ok: false, reason: "unreadable" };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { ok: false, reason: "no-sheet" };

  // A single <row r="1048576"> passes exceljs' element count — cap the row number too.
  if (ws.rowCount > maxRows) return { ok: false, reason: "too-large" };

  const rows: SheetCell[][] = [];
  let width = 0;
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const out: SheetCell[] = [];
    row.eachCell({ includeEmpty: false }, (c, colNumber) => {
      if (colNumber <= maxCols) out[colNumber - 1] = normalizeCellValue(c.value);
    });
    rows[rowNumber - 1] = out;
    width = Math.max(width, out.length);
  });
  // Fill sparse holes so every row has the same width (defval: "") and blank rows are [].
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] ?? [];
    rows[i] = r.length === 0 ? [] : Array.from({ length: width }, (_, j) => r[j] ?? "");
  }
  return { ok: true, rows };
}
