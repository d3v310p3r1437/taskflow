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
  /** Date cells keep their wall-clock time ("yyyy-mm-dd HH:mm:ss"; time-only → "HH:mm:ss"). MP-01. */
  keepTime?: boolean;
};

const DEFAULT_MAX_ROWS = 5_000;
const DEFAULT_MAX_COLS = 64;
// Hard cap on <c> elements per <row> enforced by exceljs while parsing.
const MAX_CELLS_PER_ROW = 128;
// Inflated-size caps for the parts kept by the pre-pass (bytes).
const MAX_PART_BYTES: Record<"workbook" | "rels" | "sharedStrings" | "styles" | "sheet", number> = {
  workbook: 1 * 1024 * 1024,
  rels: 1 * 1024 * 1024,
  sharedStrings: 6 * 1024 * 1024,
  styles: 4 * 1024 * 1024,
  sheet: 8 * 1024 * 1024, // a 1 000-row import is < 1 MB; text is copied several times in exceljs
};
const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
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
function inflateCapped(entry: JSZipType.JSZipObject, cap: number): Promise<{ text: string; size: number }> {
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
        resolve({ text: new TextDecoder("utf-8").decode(all), size });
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

// ── Linear XML scanning (no regex over attacker-sized input) ──────────────────
// A lazy `[\s\S]*?` regex over a 32 MB part is O(n²) when the closing tag is missing
// (7 KB zip → tens of seconds of blocked event loop), so everything below uses
// forward-only indexOf scans. Regexes only ever run on single tags capped at MAX_TAG.

const MAX_TAG = 4096;

class Malformed extends Error {}

const TAG_END = new Set([" ", "\t", "\n", "\r", ">", "/"]);

/** Index of the next `<tag` whose name ends there (so `<cols` ≠ `<colsX`), or -1. */
function findTag(xml: string, tag: string, from: number): number {
  let i = xml.indexOf("<" + tag, from);
  while (i !== -1 && !TAG_END.has(xml[i + tag.length + 1] ?? "")) i = xml.indexOf("<" + tag, i + 1);
  return i;
}

/** The opening tag text starting at `start` (bounded). */
function tagAt(xml: string, start: number): { text: string; end: number } {
  const gt = xml.indexOf(">", start);
  if (gt === -1 || gt - start > MAX_TAG) throw new Malformed();
  return { text: xml.slice(start, gt + 1), end: gt + 1 };
}

/**
 * Removes every `<tag …/>` and `<tag …>…</tag>` element (non-nesting tags only).
 * Each removal leaves a space so the two sides can't splice into a new tag
 * (`<defined<definedNames/>Names>`), and the result is re-checked.
 */
function stripElement(xml: string, tag: string): string {
  let out = "";
  let pos = 0;
  for (let i = findTag(xml, tag, 0); i !== -1; i = findTag(xml, tag, pos)) {
    const open = tagAt(xml, i);
    out += xml.slice(pos, i) + " ";
    if (open.text.endsWith("/>")) { pos = open.end; continue; }
    const close = xml.indexOf(`</${tag}>`, open.end);
    if (close === -1) throw new Malformed();
    pos = close + tag.length + 3;
  }
  const result = out + xml.slice(pos);
  if (findTag(result, tag, 0) !== -1) throw new Malformed();
  return result;
}

/** Attribute value from a single (bounded) tag; `name` may include a prefix pattern. */
function attr(tagText: string, name: RegExp): string | undefined {
  const m = new RegExp(`\\s${name.source}\\s*=\\s*(["'])(.*?)\\1`).exec(tagText);
  return m?.[2];
}

/** Occurrences of `<r>`/`<r ` (rich-text runs) — each becomes an exceljs object. */
function countRuns(xml: string, limit: number): number {
  let n = 0;
  for (let i = findTag(xml, "r", 0); i !== -1; i = findTag(xml, "r", i + 2)) if (++n > limit) break;
  return n;
}

/**
 * Counts central-directory headers (`PK\x01\x02`) in the raw bytes before JSZip builds an
 * object per entry (100k empty entries ≈ 800 MB). The EOCD's own count can't be trusted:
 * JSZip reads every header regardless of it. Stops at `limit + 1`.
 */
function centralHeaderCount(data: Uint8Array, limit: number): number {
  let n = 0;
  for (let i = 0; i + 3 < data.length; i++) {
    if (data[i] === 0x50 && data[i + 1] === 0x4b && data[i + 2] === 0x01 && data[i + 3] === 0x02) {
      if (++n > limit) break;
      i += 3;
    }
  }
  return n;
}

const MAX_ZIP_ENTRIES = 1_000; // real workbooks: a few dozen
const MAX_RICH_RUNS = 100_000;

/**
 * Builds a reduced .xlsx with only what exceljs needs to read the first sheet's values.
 * Throws TooLarge on caps, other errors on malformed input; returns null if no sheet.
 */
async function minimalWorkbook(data: Uint8Array): Promise<Uint8Array | null> {
  if (centralHeaderCount(data, MAX_ZIP_ENTRIES) > MAX_ZIP_ENTRIES) throw new TooLarge();

  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(data); // central directory only — nothing inflated yet
  let total = 0;
  const read = async (path: string, kind: keyof typeof MAX_PART_BYTES): Promise<string | null> => {
    const entry = findEntry(zip, path);
    if (!entry) return null;
    const { text, size } = await inflateCapped(entry, Math.min(MAX_PART_BYTES[kind], MAX_TOTAL_BYTES - total));
    total += size;
    return text;
  };

  const workbook = await read("xl/workbook.xml", "workbook");
  const rels = await read("xl/_rels/workbook.xml.rels", "rels");
  if (!workbook || !rels) return null;

  // First <sheet> in workbook order (what SheetNames[0] / worksheets[0] meant before).
  const sheetsAt = findTag(workbook, "sheets", 0);
  if (sheetsAt === -1) return null;
  const sheetsOpen = tagAt(workbook, sheetsAt);
  const sheetsClose = sheetsOpen.text.endsWith("/>") ? -1 : workbook.indexOf("</sheets>", sheetsOpen.end);
  if (sheetsClose === -1) return null;
  const sheetAt = findTag(workbook, "sheet", sheetsOpen.end);
  if (sheetAt === -1 || sheetAt > sheetsClose) return null;
  const sheetTag = tagAt(workbook, sheetAt).text;
  const rid = attr(sheetTag, /\w+:id/);
  if (!rid) return null;

  let target: string | undefined;
  for (let i = findTag(rels, "Relationship", 0); i !== -1; ) {
    const t = tagAt(rels, i);
    if (attr(t.text, /Id/) === rid) { target = attr(t.text, /Target/); break; }
    i = findTag(rels, "Relationship", t.end);
  }
  if (!target) return null;
  const sheetPath = resolveTarget(target);
  // exceljs only reads worksheets named xl/worksheets/sheetN.xml.
  if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(sheetPath)) return null;

  const sheet = await read(sheetPath, "sheet");
  if (sheet === null) return null;
  const sharedStrings = await read("xl/sharedStrings.xml", "sharedStrings");
  const styles = await read("xl/styles.xml", "styles");
  // Rich-text runs aren't covered by the row/cell caps; each is an object in exceljs.
  if (countRuns(sheet, MAX_RICH_RUNS) + countRuns(sharedStrings ?? "", MAX_RICH_RUNS) > MAX_RICH_RUNS) {
    throw new TooLarge();
  }

  const singleSheet = sheetTag.endsWith("/>") ? sheetTag : sheetTag + "</sheet>";
  const reducedWorkbook =
    workbook.slice(0, sheetsOpen.end) + singleSheet + workbook.slice(sheetsClose);

  const out = new JSZip();
  out.file("xl/workbook.xml", stripElement(reducedWorkbook, "definedNames"));
  out.file("xl/_rels/workbook.xml.rels", rels);
  out.file(sheetPath, stripElement(sheet, "cols"));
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

export function normalizeCellValue(v: unknown, keepTime = false): SheetCell {
  if (v === null || v === undefined) return "";
  if (typeof v === "string" || typeof v === "number" || typeof v === "boolean") return v;
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return "";
    if (!keepTime) return v.toISOString().slice(0, 10);
    // exceljs hands Excel wall-clock values back as UTC; a time-only cell is 1899-12-30.
    const iso = v.toISOString();
    return iso.startsWith("1899-12-30") ? iso.slice(11, 19) : `${iso.slice(0, 10)} ${iso.slice(11, 19)}`;
  }
  if (typeof v === "object") {
    const o = v as Record<string, unknown>;
    if (Array.isArray(o.richText)) {
      return (o.richText as RichTextPart[]).map((p) => (typeof p.text === "string" ? p.text : "")).join("");
    }
    if ("error" in o) return "";
    if ("formula" in o || "sharedFormula" in o) return normalizeCellValue(o.result, keepTime);
    if ("hyperlink" in o || "text" in o) return normalizeCellValue(o.text, keepTime);
  }
  return "";
}

// One read at a time per process: a single upload within the caps can take a few hundred
// MB transiently, so concurrent imports are queued instead of stacking up on the heap.
let queue: Promise<unknown> = Promise.resolve();

export function readFirstSheet(data: ArrayBuffer | Uint8Array, opts: ReadSheetOptions = {}): Promise<ReadSheetResult> {
  const run = queue.then(() => withTimeout(readFirstSheetNow(data, opts)));
  queue = run.catch(() => undefined);
  return run;
}

// Defence in depth: a read that never settles must not block every later import.
const READ_TIMEOUT_MS = 30_000;
function withTimeout(p: Promise<ReadSheetResult>): Promise<ReadSheetResult> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<ReadSheetResult>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, reason: "too-large" }), READ_TIMEOUT_MS);
  });
  return Promise.race([p, timeout]).finally(() => clearTimeout(timer));
}

async function readFirstSheetNow(
  data: ArrayBuffer | Uint8Array,
  opts: ReadSheetOptions,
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
      if (colNumber <= maxCols) out[colNumber - 1] = normalizeCellValue(c.value, opts.keepTime);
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
