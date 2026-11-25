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

export type SheetCell = string | number | boolean;

export type ReadSheetResult =
  | { ok: true; rows: SheetCell[][] }
  | { ok: false; reason: "no-sheet" | "unreadable" };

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

export async function readFirstSheet(data: ArrayBuffer | Uint8Array): Promise<ReadSheetResult> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  try {
    const buf = data instanceof Uint8Array ? data : new Uint8Array(data);
    // exceljs' typings want a Node Buffer; a Uint8Array/ArrayBuffer is accepted at runtime
    // (JSZip underneath), which also keeps this usable in the browser.
    await wb.xlsx.load(buf as unknown as Parameters<typeof wb.xlsx.load>[0]);
  } catch {
    return { ok: false, reason: "unreadable" };
  }
  const ws = wb.worksheets[0];
  if (!ws) return { ok: false, reason: "no-sheet" };

  const rows: SheetCell[][] = [];
  let width = 0;
  ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    const out: SheetCell[] = [];
    row.eachCell({ includeEmpty: false }, (c, colNumber) => {
      out[colNumber - 1] = normalizeCellValue(c.value);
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
