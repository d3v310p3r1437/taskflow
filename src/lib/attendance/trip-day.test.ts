import { describe, expect, it } from "vitest";
import { buildExpectedDay, computeDay } from "./day-status";
import { countAttendedDays } from "./kpi";
import { sumRows, toAttendanceRow } from "./rows";
import { DEFAULT_ATTENDANCE_SETTINGS as S } from "./settings";
import { DAY_CODES, TIMESHEET_LEGEND, summarizeDays } from "./timesheet";
import type { Punch } from "./types";

const at = (s: string) => new Date(`${s}+08:00`);
const punch = (s: string): Punch => ({ at: at(s), source: "web" });
const NOW = at("2026-12-20T12:00:00");
const MONDAY = "2026-12-14";
const SUNDAY = "2026-12-13";

const expected = (date: string, o: Partial<Parameters<typeof buildExpectedDay>[1]> = {}) =>
  buildExpectedDay(date, { isHoliday: false, onLeave: false, onTrip: true, settings: S, ...o });

describe("business trip days (MP-17)", () => {
  it("trip on a work day without punches is trip, not absent", () => {
    expect(computeDay(expected(MONDAY), [], undefined, S, NOW).status).toBe("trip");
  });
  it("trip on a scheduled work day is trip", () => {
    expect(expected(SUNDAY, { schedule: { isDayOff: false, start: "08:00", end: "17:00" } }).kind).toBe("trip");
  });
  it("trip on a weekend or a scheduled day off stays day_off", () => {
    expect(expected(SUNDAY).kind).toBe("day_off");
    expect(expected(MONDAY, { schedule: { isDayOff: true } }).kind).toBe("day_off");
  });
  it("leave and holiday win over trip", () => {
    expect(expected(MONDAY, { onLeave: true }).kind).toBe("leave");
    expect(expected(MONDAY, { isHoliday: true }).kind).toBe("holiday");
  });
  it("punches on a trip day show times but no lateness or overtime", () => {
    const r = computeDay(expected(MONDAY), [punch(`${MONDAY}T11:00:00`), punch(`${MONDAY}T15:00:00`)], undefined, S, NOW);
    expect(r).toMatchObject({ status: "trip", lateMin: 0, earlyMin: 0, workedMin: 240, overtimeMin: 0 });
    expect(r.firstIn).toEqual(at(`${MONDAY}T11:00:00`));
  });
  it("counts as attended in the KPI and has its own timesheet total and code", () => {
    const r = computeDay(expected(MONDAY), [], undefined, S, NOW);
    expect(countAttendedDays([r])).toBe(1);
    expect(summarizeDays([r])).toMatchObject({ trip: 1, workDays: 1, present: 0, absent: 0 });
    expect(DAY_CODES.trip).toBe("ТО");
    expect(TIMESHEET_LEGEND.some((l) => l.code === "ТО")).toBe(true);
  });
  it("my-attendance totals never count a trip day as absent", () => {
    const row = toAttendanceRow(computeDay(expected(MONDAY), [], undefined, S, NOW));
    expect(row.statusLabel).toBe("Томилолттой");
    expect(sumRows([row]).absentDays).toBe(0);
  });
});
