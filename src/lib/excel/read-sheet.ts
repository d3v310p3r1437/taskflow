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
// DoS hardening (exceljs' full loader is not hardened against hostile files):
//  1. Zip pre-pass (D-38, `minimalWorkbook`): only the parts needed for cell values are
//     inflated — workbook.xml, its rels, sharedStrings, styles and the FIRST sheet — each
//     with a byte cap enforced while inflating (zip bombs, lying size headers). Every
//     other sheet, media, drawing, comment and table is dropped. workbook <definedNames>
//     (expanded cell by cell by exceljs) and sheet <cols> (one object per column up to
//     `max`) are stripped.
//  2. exceljs `ignoreNodes`: <mergeCell>/<dataValidation>/conditional formatting/hyperlink
//     ranges are not loaded (also keeps merged "slave" cells empty like the old reader).
//  3. Row and cell-per-row counts are capped while parsing; columns past `maxCols` dropped.

import type JSZipType from "jszip";

export type SheetCell = string | number | boolean;

export type ReadSheetResult =
  | { ok: true; rows: SheetCell[][] }
  | { ok: false; reason: "no-sheet" | "unreadable" | "too-large" };

export type ReadSheetOptions = {
  /** Max spreadsheet row number / <row> elements accepted (default 5 000; imports pass 1 000). */
  maxRows?: number;
  /** Columns beyond this are ignored (default 64; import templates use ≤ 12). */
  maxCols?: number;
};

const DEFAULT_MAX_ROWS = 5_000;
const DEFAULT_MAX_COLS = 64;
// Hard cap on <c> elements per <row> enforced by exceljs while parsing.
const MAX_CELLS_PER_ROW = 256;
// Inflated-size caps for the parts kept by the pre-pass (bytes).
const MAX_PART_BYTES: Record<"workbook" | "rels" | "sharedStrings" | "styles" | "sheet", number> = {
  workbook: 1 * 1024 * 1024,
  rels: 1 * 1024 * 1024,
  sharedStrings: 16 * 1024 * 1024,
  styles: 4 * 1024 * 1024,
  sheet: 32 * 1024 * 1024,
};
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;
const IGNORED_NODES = ["mergeCells", "dataValidations", "conditionalFormatting", "hyperlinks", "cols", "extLst"];

class TooLarge extends Error {}

// JSZip's per-entry streaming API exists at runtime (lib/zipObject.js) but is missing from
// its typings for ZipObject.
type ZipEntryStream = {
  on(event: "data", cb: (chunk: Uint8Array) => void): ZipEntryStream;
  on(event: "end", cb: () => void): ZipEntryStream;
  on(event: "error", cb: (e: Error) => void): ZipEntryStream;
  resume(): ZipEntryStream;
  pause(): ZipEntryStream;
};

/** Inflates one entry, aborting as soon as `cap` bytes are exceeded. */
function inflateCapped(entry: JSZipType.JSZipObject, cap: number): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    let size = 0;
    let done = false;
    const s = (entry as unknown as { internalStream(t: "uint8array"): ZipEntryStream }).internalStream("uint8array");
    s.on("data", (chunk) => {
      if (done) return;
      size += chunk.length;
      if (size > cap) { done = true; s.pause(); reject(new TooLarge()); return; }
      chunks.push(chunk);
    })
      .on("error", (e) => { if (!done) { done = true; reject(e); } })
      .on("end", () => {
        if (done) return;
        done = true;
        const all = new Uint8Array(size);
        let off = 0;
        for (const c of chunks) { all.set(c, off); off += c.length; }
        resolve(new TextDecoder("utf-8").decode(all));
      })
      .resume();
  });
}

function findEntry(zip: JSZipType, path: string): JSZipType.JSZipObject | null {
  return zip.file(path) ?? zip.file("/" + path) ?? null;
}

/** Resolve a workbook relationship target ("worksheets/sheet1.xml", "/xl/worksheets/sheet1.xml"). */
function resolveTarget(target: string): string {
  if (target.startsWith("/")) return target.slice(1);
  const parts = ["xl"];
  for (const seg of target.split("/")) {
    if (seg === "..") parts.pop();
    else if (seg && seg !== ".") parts.push(seg);
  }
  return parts.join("/");
}

/**
 * Builds a reduced .xlsx with only what exceljs needs to read the first sheet's values.
 * Throws TooLarge on caps, other errors on malformed input; returns null if no sheet.
 */
async function minimalWorkbook(data: Uint8Array): Promise<Uint8Array | null> {
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data); // central directory only — nothing inflated yet
  let total = 0;
  const read = async (path: string, kind: keyof typeof MAX_PART_BYTES): Promise<string | null> => {
    const entry = findEntry(zip, path);
    if (!entry) return null;
    const text = await inflateCapped(entry, Math.min(MAX_PART_BYTES[kind], MAX_TOTAL_BYTES - total));
    total += text.length;
    return text;
  };

  const workbook = await read("xl/workbook.xml", "workbook");
  const rels = await read("xl/_rels/workbook.xml.rels", "rels");
  if (!workbook || !rels) return null;

  // First <sheet> in workbook order (what SheetNames[0] / worksheets[0] meant before).
  const sheetTag = /<sheets\b[^>]*>\s*(<sheet\b[^>]*\/?>)/.exec(workbook)?.[1];
  const rid = sheetTag && /\s\w+:id="([^"]+)"/.exec(sheetTag)?.[1];
  if (!sheetTag || !rid) return null;
  const relTag = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0])
    .find((t) => /\sId="([^"]+)"/.exec(t)?.[1] === rid);
  const target = relTag && /\bTarget="([^"]+)"/.exec(relTag)?.[1];
  if (!target) return null;
  const sheetPath = resolveTarget(target);
  // exceljs only reads worksheets named xl/worksheets/sheetN.xml.
  if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(sheetPath)) return null;

  const sheet = await read(sheetPath, "sheet");
  if (sheet === null) return null;
  const sharedStrings = await read("xl/sharedStrings.xml", "sharedStrings");
  const styles = await read("xl/styles.xml", "styles");

  const out = new JSZip();
  out.file(
    "xl/workbook.xml",
    workbook
      .replace(/<definedNames\b[\s\S]*?<\/definedNames>|<definedNames\b[^>]*\/>/g, "")
      .replace(/<sheets\b[^>]*>[\s\S]*?<\/sheets>/, `<sheets>${sheetTag.endsWith("/>") ? sheetTag : sheetTag + "</sheet>"}</sheets>`),
  );
  out.file("xl/_rels/workbook.xml.rels", rels);
  out.file(sheetPath, sheet.replace(/<cols\b[\s\S]*?<\/cols>|<cols\b[^>]*\/>/g, ""));
  if (sharedStrings !== null) out.file("xl/sharedStrings.xml", sharedStrings);
  if (styles !== null) out.file("xl/styles.xml", styles);
  return out.generateAsync({ type: "uint8array", compression: "STORE" });
}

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
    const reduced = await minimalWorkbook(data instanceof Uint8Array ? data : new Uint8Array(data));
    if (!reduced) return { ok: false, reason: "no-sheet" };
    // exceljs' typings want a Node Buffer; a Uint8Array is accepted at runtime (JSZip
    // underneath), which also keeps this usable in the browser. maxRows/maxCols are
    // honoured by exceljs' WorksheetXform (lib/xlsx/xform/sheet/worksheet-xform.js) but
    // missing from its typings.
    const loadOptions = { ignoreNodes: IGNORED_NODES, maxRows, maxCols: MAX_CELLS_PER_ROW };
    await wb.xlsx.load(
      reduced as unknown as Parameters<typeof wb.xlsx.load>[0],
      loadOptions as Parameters<typeof wb.xlsx.load>[1],
    );
  } catch (e) {
    if (e instanceof TooLarge) return { ok: false, reason: "too-large" };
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
