import { describe, expect, it } from "vitest";
import ExcelJS from "exceljs";
import { guessMapping, parseAttendanceFile, parseAttendanceRows, parseCsv, readImportGrid, IMPORT_MAX_BYTES } from "./import-parse";

const csv = (s: string) => Buffer.from(s, "utf8");

describe("parseAttendanceFile (MP-01)", () => {
  it("parses combined datetime column", async () => {
    const buf = csv("AC-No.,Name,Time\n12,Bat,2031-03-03 08:55:10\n12,Bat,2031-03-03 18:02\n");
    const r = await parseAttendanceFile(buf, "a.csv", { deviceIdCol: 0, dateTimeCol: 2, hasHeader: true });
    if (!r.ok) throw new Error(r.error);
    expect(r.errors).toEqual([]);
    expect(r.rows.map((x) => x.deviceUserId)).toEqual(["12", "12"]);
    // file clock = UB wall time: 08:55:10 UB is 00:55:10 UTC
    expect(r.rows[0].at.toISOString()).toBe("2031-03-03T00:55:10.000Z");
    expect(r.rows[1].at.toISOString()).toBe("2031-03-03T10:02:00.000Z");
  });

  it("parses separate date and time", async () => {
    const buf = csv("id;Огноо;Цаг\n7;03.03.2031;9:05\n7;2031/03/03;18:00:30\n");
    const r = await parseAttendanceFile(buf, "a.csv", { deviceIdCol: 0, dateCol: 1, timeCol: 2, hasHeader: true });
    if (!r.ok) throw new Error(r.error);
    expect(r.errors).toEqual([]);
    expect(r.rows[0].at.toISOString()).toBe("2031-03-03T01:05:00.000Z");
    expect(r.rows[1].at.toISOString()).toBe("2031-03-03T10:00:30.000Z");
  });

  it("rejects unparseable time with row number", async () => {
    const buf = csv("id,time\n1,2031-03-03 08:00\n2,not a time\n\n3,2031-03-03 25:00\n");
    const r = await parseAttendanceFile(buf, "a.csv", { deviceIdCol: 0, dateTimeCol: 1, hasHeader: true });
    if (!r.ok) throw new Error(r.error);
    expect(r.rows).toHaveLength(1);
    expect(r.errors.map((e) => e.row)).toEqual([3, 5]); // blank row 4 skipped, row numbers are file rows
    expect(r.totalRows).toBe(3);
  });

  it("reads xlsx date-time cells without losing the time", async () => {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet("s");
    ws.addRow(["AC-No.", "Time"]);
    ws.addRow([5, new Date(Date.UTC(2031, 2, 3, 8, 30, 0))]); // Excel wall clock arrives as UTC
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    const r = await parseAttendanceFile(buf, "a.xlsx", { deviceIdCol: 0, dateTimeCol: 1, hasHeader: true });
    if (!r.ok) throw new Error(r.error);
    expect(r.rows[0].deviceUserId).toBe("5");
    expect(r.rows[0].at.toISOString()).toBe("2031-03-03T00:30:00.000Z");
  });

  it("rejects wrong type, oversize and renamed zip", async () => {
    const m = { deviceIdCol: 0, dateTimeCol: 1, hasHeader: true };
    expect((await parseAttendanceFile(csv("x"), "a.txt", m)).ok).toBe(false);
    expect((await parseAttendanceFile(csv("not a zip"), "a.xlsx", m)).ok).toBe(false);
    expect((await parseAttendanceFile(Buffer.from([0x50, 0x4b, 3, 4, 0]), "a.csv", m)).ok).toBe(false);
    const big = await readImportGrid(Buffer.alloc(IMPORT_MAX_BYTES + 1, 97), "a.csv");
    expect(big.ok).toBe(false);
  });

  it("requires a usable mapping", async () => {
    const r = await parseAttendanceFile(csv("a,b\n1,2\n"), "a.csv", { deviceIdCol: 0, dateCol: 1, hasHeader: true });
    expect(r.ok).toBe(false);
  });
});

describe("parseCsv / parseAttendanceRows", () => {
  it("handles quotes, BOM and CRLF", () => {
    expect(parseCsv('﻿a,"b,1","c ""q"""\r\n1,2,3\r\n')).toEqual([["a", "b,1", 'c "q"'], ["1", "2", "3"]]);
  });
  it("accepts excel serial numbers", () => {
    const r = parseAttendanceRows([[1, 47910.375]], { deviceIdCol: 0, dateTimeCol: 1, hasHeader: false });
    expect(r.errors).toEqual([]);
    expect(r.rows[0].at.toISOString()).toBe("2031-03-03T01:00:00.000Z");
  });
});

describe("guessMapping", () => {
  it("guesses ZKTeco-like header", () => {
    expect(guessMapping(["AC-No.", "No.", "Name", "Time", "State"])).toEqual({ deviceIdCol: 0, dateTimeCol: 3, hasHeader: true });
    expect(guessMapping(["User ID", "Date", "Time"])).toEqual({ deviceIdCol: 0, dateCol: 1, timeCol: 2, hasHeader: true });
    expect(guessMapping(["Ажилтны ID", "Огноо", "Цаг"])).toEqual({ deviceIdCol: 0, dateCol: 1, timeCol: 2, hasHeader: true });
    expect(guessMapping(["foo", "bar"])).toBeNull();
  });
});
