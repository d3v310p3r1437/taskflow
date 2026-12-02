import { describe, expect, it } from "vitest";
import { allowedShiftIds, groupShiftsByHours, splitShiftOptions, sortByFirstWorkDay, hhmm } from "@/lib/work-schedule/shift-options";

const st = (id: string, workHours: number, startTime: string, name = id) => ({ id, name, workHours, startTime });

describe("U-18 allowedShiftIds", () => {
  it("unions default, allowed and override without duplicates", () => {
    expect(allowedShiftIds({ positionDefaultId: "a", positionAllowedIds: ["b", "a"], employeeOverrideId: "c" })).toEqual(["a", "b", "c"]);
  });
  it("nothing configured → empty (= offer everything)", () => {
    expect(allowedShiftIds({ positionDefaultId: null, positionAllowedIds: [], employeeOverrideId: null })).toEqual([]);
  });
});

describe("U-18 splitShiftOptions", () => {
  const all = [st("a", 8, "08:00:00"), st("b", 12, "08:00:00"), st("c", 24, "08:00:00")];
  it("empty allowed list → all primary", () => {
    expect(splitShiftOptions(all, [])).toEqual({ primary: all, others: [] });
  });
  it("splits into own and the rest", () => {
    const r = splitShiftOptions(all, ["b"]);
    expect(r.primary.map((s) => s.id)).toEqual(["b"]);
    expect(r.others.map((s) => s.id)).toEqual(["a", "c"]);
  });
});

describe("U-18 groupShiftsByHours", () => {
  it("groups by hours ascending, start time inside a group", () => {
    const g = groupShiftsByHours([st("n", 12, "20:00:00"), st("d", 12, "08:00:00"), st("e", 8, "09:00:00")]);
    expect(g.map((x) => x.label)).toEqual(["8 цаг", "12 цаг"]);
    expect(g[1].items.map((x) => x.id)).toEqual(["d", "n"]);
  });
  it("formats HH:MM", () => {
    expect(hhmm("08:30:00")).toBe("08:30");
  });
});

describe("U-19 sortByFirstWorkDay", () => {
  const e = (id: string, lastName: string, firstName = "А") => ({ id, lastName, firstName });
  const starts = new Map([["day", "08:00:00"], ["night", "20:00:00"]]);
  const w = (shiftTypeId: string) => ({ shiftTypeId, isDayOff: false });
  const off = { shiftTypeId: null, isDayOff: true };

  it("orders by first working day, then start time, then name; no shift at the bottom", () => {
    const list = [e("none", "Аюуш"), e("d3", "Бат"), e("d1n", "Цэцэг"), e("d1d", "Дорж"), e("off", "Ганаа"), e("d2", "Анар")];
    const entries = {
      d1d: { "2026-12-01": w("day") },
      d1n: { "2026-12-01": w("night"), "2026-12-02": w("day") },
      d2: { "2026-12-01": off, "2026-12-02": w("night") },
      d3: { "2026-12-03": w("day") },
      off: { "2026-12-01": off, "2026-12-05": off },
    };
    expect(sortByFirstWorkDay(list, entries, starts).map((x) => x.id)).toEqual(["d1d", "d1n", "d2", "d3", "none", "off"]);
  });

  it("same day and start → by name", () => {
    const list = [e("1", "Бат"), e("2", "Анар")];
    const entries = { 1: { "2026-12-01": w("day") }, 2: { "2026-12-01": w("day") } };
    expect(sortByFirstWorkDay(list, entries, starts).map((x) => x.id)).toEqual(["2", "1"]);
  });
});
