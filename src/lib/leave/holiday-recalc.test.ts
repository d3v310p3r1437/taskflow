import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { computeHolidayRecalc } from "./holiday-recalc";
import { STANDARD_HOLIDAY_YEARS } from "@/lib/mn-holiday-data";

const base = { startDate: "2026-06-01", endDate: "2026-06-05", workDays: 5, earlyTerminated: false };

describe("баяр өөрчлөгдөхөд амралтын дахин тооцоо", () => {
  it("Q-57: өөрчлөлтгүй бол patch null", () => {
    expect(computeHolidayRecalc(base, new Set())).toBeNull();
  });
  it("Q-57: баяр нэмэгдвэл end_date хойшилно, work_days тогтмол", () => {
    expect(computeHolidayRecalc(base, new Set(["2026-06-03"]))).toEqual({ endDate: "2026-06-08" });
  });
  it("Q-57: баяр хасагдвал end_date урагшилна", () => {
    expect(computeHolidayRecalc({ ...base, endDate: "2026-06-08" }, new Set())).toEqual({ endDate: "2026-06-05" });
  });
  it("Q-57: эрт дуусгасан бол work_days дахин тоологдоно", () => {
    expect(
      computeHolidayRecalc({ ...base, earlyTerminated: true, endDate: "2026-06-04" }, new Set(["2026-06-03"])),
    ).toEqual({ workDays: 3 });
  });
  it("Q-57: он дамжих болбол өөрчлөхгүй", () => {
    const r = { startDate: "2026-12-28", endDate: "2026-12-31", workDays: 4, earlyTerminated: false };
    expect(computeHolidayRecalc(r, new Set(["2026-12-29"]))).toBeNull();
  });
});

describe("баярын өгөгдөл", () => {
  it("Q-57: стандарт баяр 2024-2028", () => {
    expect([...STANDARD_HOLIDAY_YEARS]).toEqual([2024, 2025, 2026, 2027, 2028]);
  });
  knownBug("LEAVE-007", "Q-57: 2029 оны баярын өгөгдөл бэлэн байх", () => {
    expect((STANDARD_HOLIDAY_YEARS as readonly number[]).includes(2029)).toBe(true);
  });
});
