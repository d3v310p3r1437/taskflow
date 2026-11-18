import { describe, it, expect } from "vitest";
import { computeHolidayRecalc } from "./holiday-recalc";
import { STANDARD_HOLIDAY_YEARS, buildHolidayRows, missingLunarHolidays } from "@/lib/mn-holiday-data";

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

describe("баярын өгөгдөл (ХТХ 97.1)", () => {
  it("LEAVE-007 · Q-57: 2029 оны баярын өгөгдөл бэлэн байх (тогтмол баяр)", () => {
    expect((STANDARD_HOLIDAY_YEARS as readonly number[]).includes(2029)).toBe(true);
  });
  it("97.1.6: Наадам 7/10–7/15 (6 өдөр), Их дэлхийн гэгээрэл гэсэн нэр байхгүй", () => {
    const rows = buildHolidayRows("org", [2027]);
    expect(rows.filter((r) => r.holidayDate.startsWith("2027-07-")).map((r) => r.holidayDate))
      .toEqual(["2027-07-10", "2027-07-11", "2027-07-12", "2027-07-13", "2027-07-14", "2027-07-15"]);
    expect(rows.some((r) => /гэгээрэл/i.test(r.name))).toBe(false);
  });
  it("билгийн тооллын баярыг кодод таамаглахгүй — ХН бүртгэнэ, дутууг сануулна", () => {
    expect(buildHolidayRows("org", [2027]).some((r) => r.name === "Цагаан сар")).toBe(false);
    expect(missingLunarHolidays(2027, ["Цагаан сар", "Цагаан сар"])).toEqual(["Бурхан багшийн Их дүйчин өдөр", "Их Эзэн Чингис хааны өдөр"]);
  });
});
