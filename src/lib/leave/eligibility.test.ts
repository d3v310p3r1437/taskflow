import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { addMonths, tenureEligibleFrom, gapNextEligible, violatesTenureRule, violatesGapRule, sumYearUsage } from "./eligibility";
import { monthsBetween } from "@/lib/utils/service-duration";

const d = (s: string) => new Date(s + "T00:00:00");

describe("leave eligibility (одоогийн ажиллагаа)", () => {
  it("Q-41: addMonths сарыг нэмнэ", () => {
    expect(addMonths(d("2026-01-15"), 10).getMonth()).toBe(10);
  });
  it("Q-41: одоогийн код 10 сарын дүрмийг хэрэгжүүлдэг", () => {
    expect(tenureEligibleFrom("2026-01-01").getMonth()).toBe(10);
    expect(violatesTenureRule("2026-01-01", d("2026-10-31"))).toBe(true);
    expect(violatesTenureRule("2026-01-01", d("2026-11-01"))).toBe(false);
  });
  it("Q-41: одоогийн код 6 сарын зайг хэрэгжүүлдэг", () => {
    expect(gapNextEligible("2026-03-01").getMonth()).toBe(8);
    expect(violatesGapRule("2026-03-01", d("2026-08-31"))).toBe(true);
    expect(violatesGapRule("2026-03-01", d("2026-09-01"))).toBe(false);
  });
  it("Q-42: approved/pending-ийг тусад нь нэмнэ", () => {
    expect(
      sumYearUsage([
        { status: "approved", workDays: 10 },
        { status: "pending", workDays: 3 },
        { status: "approved", workDays: 2 },
      ]),
    ).toEqual({ usedDays: 12, pendingDays: 3 });
  });
});

describe("leave eligibility (батлагдсан дүрэм)", () => {
  knownBug("LEAVE-001", "Q-41: эрх 6 сарын дараа үүснэ (ХТХ 99.2), 10 сар биш", () => {
    expect(violatesTenureRule("2026-01-01", d("2026-07-15"))).toBe(false);
  });
  knownBug("LEAVE-001", "Q-41: 6 сарын зай анхдагчаар идэвхгүй (байгууллагын тохиргоо)", () => {
    expect(violatesGapRule("2026-03-01", d("2026-05-01"))).toBe(false);
  });
  knownBug("LEAVE-002", "Q-42: стажийн сар төгсгөлийн өдрийг оролцуулна (01-01 -> 12-31 = 12 сар)", () => {
    expect(monthsBetween(d("2020-01-01"), d("2020-12-31"))).toBe(12);
  });
});
