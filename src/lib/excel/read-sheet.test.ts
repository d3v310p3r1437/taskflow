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
