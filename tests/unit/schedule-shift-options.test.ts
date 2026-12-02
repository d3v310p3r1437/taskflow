import { describe, expect, it } from "vitest";
import { allowedShiftIds, groupShiftsByHours, splitShiftOptions, sortByFirstDay, hhmm } from "@/lib/work-schedule/shift-options";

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

describe("U-19 sortByFirstDay", () => {
  const e = (id: string, lastName: string, firstName = "А") => ({ id, lastName, firstName });
  it("1st-day workers first by start time, then the rest by name", () => {
    const list = [e("1", "Бат"), e("2", "Анар"), e("3", "Цэцэг"), e("4", "Дорж")];
    const starts = new Map([["3", "20:00:00"], ["4", "08:00:00"]]);
    expect(sortByFirstDay(list, starts).map((x) => x.id)).toEqual(["4", "3", "2", "1"]);
  });
  it("same start time → by name", () => {
    const list = [e("1", "Бат"), e("2", "Анар")];
    const starts = new Map([["1", "08:00:00"], ["2", "08:00:00"]]);
    expect(sortByFirstDay(list, starts).map((x) => x.id)).toEqual(["2", "1"]);
  });
});
