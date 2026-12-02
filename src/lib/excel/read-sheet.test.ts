import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import JSZip from "jszip"; // exceljs' own dependency — used only to craft malicious sheet XML
import { isLegacyXls, normalizeCellValue, readFirstSheet } from "./read-sheet";

async function build(fill: (ws: ExcelJS.Worksheet) => void): Promise<Uint8Array> {
  const wb = new ExcelJS.Workbook();
  fill(wb.addWorksheet("Sheet1"));
  wb.addWorksheet("Second").getCell("A1").value = "ignored";
  return new Uint8Array(await wb.xlsx.writeBuffer());
}

describe("readFirstSheet (DEP-004)", () => {
  it("maps rows to spreadsheet row numbers, fills holes with \"\" and keeps blank rows empty", async () => {
    const buf = await build((ws) => {
      ws.getCell("A1").value = "Асуулт";
      ws.getCell("C1").value = "Оноо";
      ws.getCell("A3").value = "Монгол улсын нийслэл?";
      ws.getCell("C3").value = 5;
    });
    const r = await readFirstSheet(buf);
    expect(r).toEqual({
      ok: true,
      rows: [["Асуулт", "", "Оноо"], [], ["Монгол улсын нийслэл?", "", 5]],
    });
  });

  it("reads only the first worksheet", async () => {
    const buf = await build((ws) => { ws.getCell("A1").value = "first"; });
    const r = await readFirstSheet(buf);
    expect(r.ok && r.rows).toEqual([["first"]]);
  });

  it("flattens rich text, formulas, hyperlinks, booleans and dates", async () => {
    const buf = await build((ws) => {
      ws.getCell("A1").value = { richText: [{ text: "Улаан" }, { font: { bold: true }, text: "баатар" }] };
      ws.getCell("B1").value = { formula: "1+2", result: 3 };
      ws.getCell("C1").value = { text: "холбоос", hyperlink: "https://example.com" };
      ws.getCell("D1").value = true;
      ws.getCell("E1").value = new Date(Date.UTC(2026, 10, 25));
    });
    const r = await readFirstSheet(buf);
    expect(r.ok && r.rows[0]).toEqual(["Улаанбаатар", 3, "холбоос", true, "2026-11-25"]);
  });

  it("keeps merged slave cells empty (merges are not loaded)", async () => {
    const buf = await build((ws) => {
      ws.getCell("A1").value = "Ангилал";
      ws.getCell("B1").value = "Урт асуулт";
      ws.mergeCells("B1:D1");
      ws.getCell("E1").value = "Хариулт";
    });
    const r = await readFirstSheet(buf);
    expect(r.ok && r.rows[0]).toEqual(["Ангилал", "Урт асуулт", "", "", "Хариулт"]);
  });

  it("does not expand a huge <mergeCell>/<dataValidation> range (DoS)", async () => {
    const zip = await JSZip.loadAsync(await build((ws) => { ws.getCell("A1").value = "ok"; }));
    const path = "xl/worksheets/sheet1.xml";
    const xml = await zip.file(path)!.async("string");
    zip.file(path, xml.replace("</sheetData>",
      `</sheetData><mergeCells count="1"><mergeCell ref="A1:XFD1048576"/></mergeCells>` +
      `<dataValidations count="1"><dataValidation type="list" sqref="A1:XFD1048576"><formula1>"a,b"</formula1></dataValidation></dataValidations>`));
    const bomb = await zip.generateAsync({ type: "uint8array" });
    const t = Date.now();
    const r = await readFirstSheet(bomb);
    expect(r).toEqual({ ok: true, rows: [["ok"]] });
    expect(Date.now() - t).toBeLessThan(2_000);
  });

  async function patch(buf: Uint8Array, edits: Record<string, (xml: string) => string>): Promise<Uint8Array> {
    const zip = await JSZip.loadAsync(buf);
    for (const [path, fn] of Object.entries(edits)) zip.file(path, fn(await zip.file(path)!.async("string")));
    return zip.generateAsync({ type: "uint8array", compression: "DEFLATE" });
  }
  const timed = async (buf: Uint8Array) => {
    const t = Date.now();
    const r = await readFirstSheet(buf);
    expect(Date.now() - t).toBeLessThan(2_000);
    return r;
  };

  it("does not expand <cols max> or workbook <definedNames> ranges (DoS, D-38)", async () => {
    const base = await build((ws) => { ws.getCell("A1").value = "ok"; });
    const bomb = await patch(base, {
      "xl/worksheets/sheet1.xml": (x) => x.replace("<sheetData>", `<cols><col min="1" max="50000000" width="9"/></cols><sheetData>`),
      "xl/workbook.xml": (x) => x.replace("</workbook>",
        `<definedNames><definedName name="big">Sheet1!$A$1:$XFD$1048576</definedName></definedNames></workbook>`),
    });
    expect(await timed(bomb)).toEqual({ ok: true, rows: [["ok"]] });
  });

  it("never parses sheets other than the first (bombs in later sheets are dropped)", async () => {
    const base = await build((ws) => { ws.getCell("A1").value = "first"; });
    const bomb = await patch(base, {
      "xl/worksheets/sheet2.xml": (x) => x.replace("</sheetData>",
        `</sheetData><mergeCells count="1"><mergeCell ref="A1:XFD1048576"/></mergeCells>`)
        .replace("<sheetData>", `<cols><col min="1" max="50000000"/></cols><sheetData>`),
    });
    expect(await timed(bomb)).toEqual({ ok: true, rows: [["first"]] });
  });

  it("follows workbook order, not file names, for the first sheet", async () => {
    const wb = new ExcelJS.Workbook();
    wb.addWorksheet("A").getCell("A1").value = "a";
    wb.addWorksheet("B").getCell("A1").value = "b";
    const buf = await patch(new Uint8Array(await wb.xlsx.writeBuffer()), {
      // swap the two <sheet> entries so workbook order is B, A
      "xl/workbook.xml": (x) => x.replace(/(<sheet [^>]*name="A"[^>]*\/>)(<sheet [^>]*name="B"[^>]*\/>)/, "$2$1"),
    });
    const r = await readFirstSheet(buf);
    expect(r.ok && r.rows).toEqual([["b"]]);
  });

  it("aborts inflating a zip-bombed part (size checked while inflating)", async () => {
    const base = await build((ws) => { ws.getCell("A1").value = "ok"; });
    const pad = " ".repeat(40 * 1024 * 1024); // ~40 MB of whitespace deflates to ~40 KB
    const bomb = await patch(base, { "xl/worksheets/sheet1.xml": (x) => x.replace("<sheetData>", pad + "<sheetData>") });
    expect(bomb.length).toBeLessThan(1024 * 1024);
    expect(await timed(bomb)).toEqual({ ok: false, reason: "too-large" });
  }, 30_000); // building the 40 MB fixture (deflate) takes ~5 s on a busy machine; `timed` still bounds the reader to 2 s

  it("scans unclosed tags in linear time (no regex backtracking)", async () => {
    const base = await build((ws) => { ws.getCell("A1").value = "ok"; });
    const junk = "<cols".repeat(200_000); // ~1 MB, deflates to a few KB
    const sheetBomb = await patch(base, { "xl/worksheets/sheet1.xml": (x) => x.replace("<sheetData>", junk + "<sheetData>") });
    expect((await timed(sheetBomb)).ok).toBe(false);
    const wbBomb = await patch(base, { "xl/workbook.xml": (x) => x.replace("<sheets>", "<definedNames".repeat(200_000) + "<sheets>") });
    expect((await timed(wbBomb)).ok).toBe(false);
    const relsBomb = await patch(base, { "xl/_rels/workbook.xml.rels": (x) => x.replace(/<Relationship /g, "<Relationship".repeat(50_000) + " ") });
    expect((await timed(relsBomb)).ok).toBe(false);
  });

  it("stripping can't splice a new <definedNames> out of the surrounding text", async () => {
    const base = await build((ws) => { ws.getCell("A1").value = "ok"; });
    const bomb = await patch(base, {
      "xl/workbook.xml": (x) => x.replace("</workbook>",
        `<defined<definedNames/>Names><definedName name="big">Sheet1!$A$1:$XFD$1048576</definedName></definedNames></workbook>`),
    });
    expect((await timed(bomb)).ok).toBe(false);
  });

  it("counts real central-directory headers, not the (spoofable) EOCD total", async () => {
    const zip = await JSZip.loadAsync(await build((ws) => { ws.getCell("A1").value = "ok"; }));
    for (let i = 0; i < 1_500; i++) zip.file(`junk/${i}`, "");
    const buf = await zip.generateAsync({ type: "uint8array" });
    const eocd = buf.lastIndexOf(0x06) - 3; // PK\x05\x06
    expect([buf[eocd], buf[eocd + 1], buf[eocd + 2], buf[eocd + 3]]).toEqual([0x50, 0x4b, 0x05, 0x06]);
    buf[eocd + 8] = 1; buf[eocd + 9] = 0; buf[eocd + 10] = 1; buf[eocd + 11] = 0; // claim 1 entry
    expect(await timed(buf)).toEqual({ ok: false, reason: "too-large" });
  });

  it("accepts single-quoted attributes", async () => {
    const base = await build((ws) => { ws.getCell("A1").value = "ok"; });
    const buf = await patch(base, {
      "xl/workbook.xml": (x) => x.replace(/r:id="([^"]+)"/, "r:id='$1'"),
      "xl/_rels/workbook.xml.rels": (x) => x.replace(/Id="(rId\d+)"/g, "Id='$1'"),
    });
    expect(await readFirstSheet(buf)).toEqual({ ok: true, rows: [["ok"]] });
  });

  it("rejects too many zip entries and too many rich-text runs", async () => {
    const zip = await JSZip.loadAsync(await build((ws) => { ws.getCell("A1").value = "ok"; }));
    for (let i = 0; i < 1_500; i++) zip.file(`junk/${i}`, "");
    expect(await timed(await zip.generateAsync({ type: "uint8array" }))).toEqual({ ok: false, reason: "too-large" });

    const runs = "<r><t>a</t></r>".repeat(120_000);
    const runBomb = await patch(await build((ws) => { ws.getCell("A1").value = "ok"; }), {
      "xl/sharedStrings.xml": (x) => x.replace("</sst>", `<si>${runs}</si></sst>`),
    });
    expect(await timed(runBomb)).toEqual({ ok: false, reason: "too-large" });
  });

  it("rejects sheets past the row cap and ignores columns past the column cap", async () => {
    const far = await build((ws) => { ws.getCell("A1").value = "x"; ws.getCell("A1048576").value = "y"; });
    expect(await readFirstSheet(far)).toEqual({ ok: false, reason: "too-large" });

    const many = await build((ws) => { for (let i = 1; i <= 30; i++) ws.getCell(`A${i}`).value = i; });
    expect(await readFirstSheet(many, { maxRows: 20 })).toEqual({ ok: false, reason: "too-large" });

    const wide = await build((ws) => { ws.getCell("A1").value = "a"; ws.getCell("XFD1").value = "z"; });
    expect(await readFirstSheet(wide)).toEqual({ ok: true, rows: [["a"]] });
  });

  it("returns unreadable for non-xlsx bytes", async () => {
    expect(await readFirstSheet(new TextEncoder().encode("not a zip"))).toEqual({ ok: false, reason: "unreadable" });
  });

  it("normalizes error cells and formulas without a result to \"\"", () => {
    expect(normalizeCellValue({ error: "#DIV/0!" })).toBe("");
    expect(normalizeCellValue({ formula: "A1" })).toBe("");
    expect(normalizeCellValue(null)).toBe("");
  });

  it("detects legacy .xls (OLE2) signature", () => {
    expect(isLegacyXls(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]))).toBe(true);
    expect(isLegacyXls(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0]))).toBe(false);
  });
});
