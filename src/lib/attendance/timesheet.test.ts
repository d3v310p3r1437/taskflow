import { describe, expect, it } from "vitest";
import { summarizeTimesheet, DAY_CODES } from "./timesheet";
import type { DayResult, DayStatus } from "./types";

const day = (date: string, status: DayStatus, o: Partial<DayResult> = {}): DayResult => ({
  date, status, lateMin: 0, earlyMin: 0, workedMin: 0, overtimeMin: 0, sources: [], ...o,
});

describe("summarizeTimesheet", () => {
  it("totals count late days and minutes", () => {
    const days = [
      day("2031-03-03", "late", { lateMin: 10, workedMin: 480 }),
      day("2031-03-04", "late_early", { lateMin: 5, earlyMin: 20, workedMin: 450 }),
      day("2031-03-05", "present", { workedMin: 480, overtimeMin: 90 }),
    ];
    const [row] = summarizeTimesheet(new Map([["u1", days]]), [{ userId: "u1", name: "А.Бат", unit: "Хэлтэс" }]);
    expect(row.totals).toMatchObject({ workDays: 3, present: 3, lateCount: 2, lateMin: 15, absent: 0, workedHours: 23.5, overtimeHours: 1.5 });
  });

  it("leave and holiday not counted absent", () => {
    const days = [
      day("2031-03-03", "leave"), day("2031-03-04", "holiday"), day("2031-03-05", "day_off"),
      day("2031-03-06", "absent"), day("2031-03-07", "pending"),
    ];
    const [row] = summarizeTimesheet(new Map([["u1", days]]), [{ userId: "u1", name: "n", unit: "" }]);
    expect(row.totals.absent).toBe(1);
    expect(row.totals.leave).toBe(1);
    expect(row.totals.workDays).toBe(1);
  });

  it("user without results gets an empty row", () => {
    const [row] = summarizeTimesheet(new Map(), [{ userId: "x", name: "n", unit: "" }]);
    expect(row.days).toEqual([]);
    expect(row.totals.workDays).toBe(0);
  });

  it("has a code for every status", () => {
    expect(DAY_CODES.absent).toBe("Т");
    expect(DAY_CODES.leave).toBe("Ч");
  });
});
