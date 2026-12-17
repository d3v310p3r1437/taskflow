import { describe, expect, it } from "vitest";
import { assignPunches, buildExpectedDay, computeDay } from "./day-status";
import { DEFAULT_ATTENDANCE_SETTINGS as S } from "./settings";
import type { AttendanceSettings, Punch } from "./types";

const d = (s: string) => new Date(`${s}+08:00`);
const P = (s: string, source: Punch["source"] = "web"): Punch => ({ at: d(s), source });
const NOW = d("2026-12-15T12:00:00"); // Tuesday
const work = (date: string, s: AttendanceSettings = S) =>
  buildExpectedDay(date, { isHoliday: false, onLeave: false, settings: s });

describe("buildExpectedDay", () => {
  it("holiday has priority over leave and schedule", () => {
    const x = buildExpectedDay("2026-12-14", { isHoliday: true, onLeave: true, schedule: { isDayOff: false }, settings: S });
    expect(x.kind).toBe("holiday");
  });
  it("schedule day off is day_off", () => {
    const x = buildExpectedDay("2026-12-14", { schedule: { isDayOff: true }, isHoliday: false, onLeave: false, settings: S });
    expect(x.kind).toBe("day_off");
  });
  it("weekend default is day_off", () => {
    expect(work("2026-12-13").kind).toBe("day_off"); // Sunday
    expect(work("2026-12-12").kind).toBe("day_off"); // Saturday
    expect(work("2026-12-14").kind).toBe("work");
  });
  it("accepts Postgres HH:MM:SS times", () => {
    const x = buildExpectedDay("2026-12-14", { schedule: { isDayOff: false, start: "20:00:00", end: "08:00:00" }, isHoliday: false, onLeave: false, settings: S });
    expect(x.start).toEqual(d("2026-12-14T20:00:00"));
    expect(x.end).toEqual(d("2026-12-15T08:00:00"));
    const y = buildExpectedDay("2026-12-14", { schedule: { isDayOff: false, start: "09:00:00", end: "18:00:00" }, isHoliday: false, onLeave: false, settings: S });
    expect(y.start).toEqual(d("2026-12-14T09:00:00"));
  });
  it("throws on malformed time", () => {
    expect(() => buildExpectedDay("2026-12-14", { schedule: { isDayOff: false, start: "9am", end: "18:00" }, isHoliday: false, onLeave: false, settings: S })).toThrow();
  });
  it("night shift end is next day", () => {
    const x = buildExpectedDay("2026-12-14", { schedule: { isDayOff: false, start: "20:00", end: "08:00" }, isHoliday: false, onLeave: false, settings: S });
    expect(x.end).toEqual(d("2026-12-15T08:00:00"));
  });
});

describe("computeDay", () => {
  const run = (date: string, punches: Punch[], s = S, corr?: Parameters<typeof computeDay>[2], now = NOW) =>
    computeDay(work(date), punches, corr, s, now);

  it("holiday without punches is holiday not absent", () => {
    const day = buildExpectedDay("2026-12-14", { isHoliday: true, onLeave: false, settings: S });
    expect(computeDay(day, [], undefined, S, NOW).status).toBe("holiday");
  });
  it("leave day is leave", () => {
    const day = buildExpectedDay("2026-12-14", { isHoliday: false, onLeave: true, settings: S });
    expect(computeDay(day, [], undefined, S, NOW).status).toBe("leave");
  });
  it("schedule day off is day_off", () => {
    const day = buildExpectedDay("2026-12-14", { schedule: { isDayOff: true }, isHoliday: false, onLeave: false, settings: S });
    expect(computeDay(day, [], undefined, S, NOW).status).toBe("day_off");
  });
  it("weekend default is day_off", () => {
    expect(run("2026-12-13", []).status).toBe("day_off");
  });
  it("on time 09:00–18:05 is present, overtime 5", () => {
    const r = run("2026-12-14", [P("2026-12-14T09:00:00"), P("2026-12-14T18:05:00")]);
    expect(r.status).toBe("present");
    expect(r.overtimeMin).toBe(5);
  });
  it("08:58–18:05 is present, early arrival counts per worked-minus-planned formula", () => {
    const r = run("2026-12-14", [P("2026-12-14T08:58:00"), P("2026-12-14T18:05:00")]);
    expect(r.status).toBe("present");
    expect(r.workedMin).toBe(487);
    expect(r.overtimeMin).toBe(7);
  });
  it("09:07 with grace 5 is late 7", () => {
    const r = run("2026-12-14", [P("2026-12-14T09:07:00"), P("2026-12-14T18:00:00")], { ...S, lateGraceMin: 5 });
    expect(r.status).toBe("late");
    expect(r.lateMin).toBe(7);
  });
  it("09:04 with grace 5 is present", () => {
    const r = run("2026-12-14", [P("2026-12-14T09:04:00"), P("2026-12-14T18:00:00")], { ...S, lateGraceMin: 5 });
    expect(r.status).toBe("present");
    expect(r.lateMin).toBe(0);
  });
  it("early leave and late_early", () => {
    expect(run("2026-12-14", [P("2026-12-14T09:00:00"), P("2026-12-14T17:30:00")]).status).toBe("early_leave");
    const r = run("2026-12-14", [P("2026-12-14T09:10:00"), P("2026-12-14T17:30:00")]);
    expect(r.status).toBe("late_early");
    expect(r.earlyMin).toBe(30);
  });
  it("single punch is incomplete", () => {
    expect(run("2026-12-14", [P("2026-12-14T09:00:00")]).status).toBe("incomplete");
  });
  it("no punch yesterday absent, today pending", () => {
    expect(run("2026-12-14", []).status).toBe("absent");
    expect(run("2026-12-15", []).status).toBe("pending");
  });
  it("break 60 subtracted only when worked > 60", () => {
    const short = run("2026-12-14", [P("2026-12-14T09:00:00"), P("2026-12-14T09:50:00")]);
    expect(short.workedMin).toBe(50);
    const long = run("2026-12-14", [P("2026-12-14T09:00:00"), P("2026-12-14T12:00:00")]);
    expect(long.workedMin).toBe(120);
  });
  it("correction overrides raw punches", () => {
    const r = run("2026-12-14", [P("2026-12-14T09:30:00"), P("2026-12-14T17:00:00")], S, {
      date: "2026-12-14", in: d("2026-12-14T09:00:00"), out: d("2026-12-14T18:00:00"),
    });
    expect(r.status).toBe("present");
    expect(r.firstIn).toEqual(d("2026-12-14T09:00:00"));
    expect(r.sources).toContain("correction");
  });
  it("out-only correction with no raw punches is incomplete", () => {
    const r = run("2026-12-14", [], S, { date: "2026-12-14", out: d("2026-12-14T18:00:00") });
    expect(r.status).toBe("incomplete");
    expect(r.lastOut).toEqual(d("2026-12-14T18:00:00"));
    expect(r.firstIn).toBeUndefined();
  });
  it("out-only correction takes the in side from raw punches", () => {
    const r = run("2026-12-14", [P("2026-12-14T09:00:00")], S, { date: "2026-12-14", out: d("2026-12-14T18:00:00") });
    expect(r.status).toBe("present");
  });
  it("in-only correction + single later raw punch is present", () => {
    const r = run("2026-12-14", [P("2026-12-14T18:00:00")], S, { date: "2026-12-14", in: d("2026-12-14T09:00:00") });
    expect(r.status).toBe("present");
    expect(r.firstIn).toEqual(d("2026-12-14T09:00:00"));
    expect(r.lastOut).toEqual(d("2026-12-14T18:00:00"));
  });
  it("out-only correction + single earlier raw punch is present", () => {
    const r = run("2026-12-14", [P("2026-12-14T09:00:00")], S, { date: "2026-12-14", out: d("2026-12-14T18:00:00") });
    expect(r.status).toBe("present");
  });
  it("one-sided correction with no raw punch on the other side is incomplete", () => {
    expect(run("2026-12-14", [], S, { date: "2026-12-14", in: d("2026-12-14T09:00:00") }).status).toBe("incomplete");
    // raw punch on the wrong side of the corrected time does not count
    expect(run("2026-12-14", [P("2026-12-14T08:00:00")], S, { date: "2026-12-14", in: d("2026-12-14T09:00:00") }).status).toBe("incomplete");
    expect(run("2026-12-14", [P("2026-12-14T19:00:00")], S, { date: "2026-12-14", out: d("2026-12-14T18:00:00") }).status).toBe("incomplete");
  });
  it("punch on holiday counts as overtime", () => {
    const day = buildExpectedDay("2026-12-14", { isHoliday: true, onLeave: false, settings: S });
    const r = computeDay(day, [P("2026-12-14T10:00:00"), P("2026-12-14T14:00:00")], undefined, S, NOW);
    expect(r.status).toBe("holiday");
    expect(r.overtimeMin).toBe(240);
  });
});

describe("assignPunches", () => {
  const night = (date: string) =>
    buildExpectedDay(date, { schedule: { isDayOff: false, start: "20:00", end: "08:00" }, isHoliday: false, onLeave: false, settings: S });

  it("night shift punch belongs to previous day", () => {
    const days = [night("2026-12-14"), night("2026-12-15")];
    const punches = [P("2026-12-14T19:55:00"), P("2026-12-15T07:58:00")];
    const map = assignPunches(punches, days);
    expect(map.get("2026-12-14")).toHaveLength(2);
    expect(map.get("2026-12-15")).toHaveLength(0);
    const r = computeDay(days[0], map.get("2026-12-14")!, undefined, { ...S, earlyGraceMin: 5 }, d("2026-12-16T12:00:00"));
    expect(r.status).toBe("present");
  });
  it("overlapping windows pick nearest start", () => {
    // day A 08:00-16:00, day B (next) 08:00-16:00 -> A window ends 22:00, B starts 04:00 next day: no overlap.
    // Use long shifts: A 06:00-22:00 (window to 04:00 next), B 06:00-22:00 (window from 02:00)
    const mk = (date: string) =>
      buildExpectedDay(date, { schedule: { isDayOff: false, start: "06:00", end: "22:00" }, isHoliday: false, onLeave: false, settings: S });
    const days = [mk("2026-12-14"), mk("2026-12-15")];
    const map = assignPunches([P("2026-12-15T03:00:00"), P("2026-12-15T02:00:00")], days);
    // 03:00 is 3h before B start, 21h after A start -> B
    expect(map.get("2026-12-15")).toHaveLength(2);
    expect(map.get("2026-12-14")).toHaveLength(0);
  });
  it("23:30 UB punch lands on that UB date", () => {
    const days = [work("2026-12-13")]; // Sunday, day off
    const map = assignPunches([P("2026-12-13T23:30:00")], days);
    expect(map.get("2026-12-13")).toHaveLength(1);
    expect(d("2026-12-13T23:30:00").toISOString()).toBe("2026-12-13T15:30:00.000Z");
  });
});
