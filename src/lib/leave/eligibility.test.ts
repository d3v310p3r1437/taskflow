import { describe, it, expect } from "vitest";
import {
  addMonthsStr, tenureEligibleFrom, violatesTenureRule, gapNextEligible, violatesGapRule,
  violatesSplitRule, isMinorOn, sumYearUsage,
} from "./eligibility";
import { monthsBetween } from "@/lib/utils/service-duration";

const d = (s: string) => new Date(s + "T00:00:00");

describe("ээлжийн амралтын эрх (ХТХ 99, Q-41)", () => {
  it("addMonthsStr сарын сүүлийг хавчина", () => {
    expect(addMonthsStr("2026-08-31", 6)).toBe("2027-02-28");
    expect(addMonthsStr("2026-01-15", 6)).toBe("2026-07-15");
  });
  it("LEAVE-001 · Q-41: эрх 6 сарын дараа үүснэ (ХТХ 99.2), 10 сар биш", () => {
    expect(tenureEligibleFrom("2026-01-01")).toBe("2026-07-01");
    expect(violatesTenureRule("2026-01-01", "2026-06-30")).toBe(true);
    expect(violatesTenureRule("2026-01-01", "2026-07-15")).toBe(false);
  });
  it("LEAVE-001 · Q-41: 6 сарын зай анхдагчаар идэвхгүй (байгууллагын тохиргоо)", () => {
    expect(violatesGapRule("2026-03-01", "2026-05-01", 0)).toBe(false);
    expect(gapNextEligible("2026-03-01", 0)).toBeNull();
    expect(violatesGapRule("2026-03-01", "2026-08-31", 6)).toBe(true);
    expect(violatesGapRule("2026-03-01", "2026-09-01", 6)).toBe(false);
  });
  it("ХТХ 99.8: хэсэгчилсэн амралтын нэг хэсэг ≥10 ажлын өдөр байх боломжийг хадгална", () => {
    // 15-day right, nothing used: a 5-day part leaves 10 → still possible
    expect(violatesSplitRule({ workDays: 5, entitlement: 15, usedOrPending: 0, hasLongPart: false })).toBe(false);
    // a 6-day part would leave 9 → no 10-day part possible any more
    expect(violatesSplitRule({ workDays: 6, entitlement: 15, usedOrPending: 0, hasLongPart: false })).toBe(true);
    // once a ≥10-day part exists, short parts are fine
    expect(violatesSplitRule({ workDays: 3, entitlement: 15, usedOrPending: 10, hasLongPart: true })).toBe(false);
    // a request that is itself ≥10 days is always fine
    expect(violatesSplitRule({ workDays: 10, entitlement: 15, usedOrPending: 0, hasLongPart: false })).toBe(false);
  });
  it("LEAVE-004 · ХТХ 99.4: 18 нас хүрээгүйг төрсөн огнооноос тодорхойлно", () => {
    expect(isMinorOn("2009-03-10", "2027-03-09")).toBe(true);
    expect(isMinorOn("2009-03-10", "2027-03-10")).toBe(false);
    expect(isMinorOn(null, "2027-03-10")).toBe(false);
  });
  it("approved/pending-ийг тусад нь нэмнэ", () => {
    expect(sumYearUsage([
      { status: "approved", workDays: 10 },
      { status: "pending", workDays: 3 },
      { status: "approved", workDays: 2 },
    ])).toEqual({ usedDays: 12, pendingDays: 3 });
  });
  it("LEAVE-002 · Q-42: стажийн сар төгсгөлийн өдрийг оролцуулна (01-01 -> 12-31 = 12 сар)", () => {
    expect(monthsBetween(d("2020-01-01"), d("2020-12-31"))).toBe(12);
  });
});
