import { describe, it, expect } from "vitest";
import { keyResultProgress, objectiveProgress } from "./progress";
import { computePeriodDates, getPeriodLabel } from "@/lib/utils/period";

const kr = (start: number, target: number, current: number, unit = "number") => ({ unit, startValue: start, targetValue: target, currentValue: current });

describe("OKR KR ахиц (Q-08: лавлагаа, fail-safe)", () => {
  it("(current-start)/(target-start)", () => expect(keyResultProgress(kr(0, 200, 50))).toBe(25));
  it("0–100 хооронд тайрна", () => { expect(keyResultProgress(kr(0, 10, 50))).toBe(100); expect(keyResultProgress(kr(10, 20, 0))).toBe(0); });
  it("target===start → null (0-д хуваахгүй)", () => expect(keyResultProgress(kr(5, 5, 5))).toBeNull());
  it("буурах зорилт (start>target)", () => expect(keyResultProgress(kr(100, 50, 75))).toBe(50));
  it("binary: 0 эсвэл 100", () => { expect(keyResultProgress(kr(0, 1, 1, "binary"))).toBe(100); expect(keyResultProgress(kr(0, 1, 0, "binary"))).toBe(0); });
});

describe("OKR зорилгын ахиц", () => {
  it("өөрийн KR-ийн дундаж, null хасна", () => {
    expect(objectiveProgress({ keyResults: [kr(0, 10, 10), kr(0, 10, 0), kr(1, 1, 1)], children: [] })).toBe(50);
  });
  it("KR байхгүй → дэд зорилгын дундаж (cancelled хасна)", () => {
    const child = (status: string, c: number) => ({ status, keyResults: [kr(0, 100, c)], children: [] });
    expect(objectiveProgress({ keyResults: [], children: [child("active", 80), child("cancelled", 0), child("active", 40)] })).toBe(60);
  });
  it("юу ч байхгүй → null", () => expect(objectiveProgress({ keyResults: [], children: [] })).toBeNull());
});

describe("Q-07(4)/Q-50 мөчлөгийн огноо", () => {
  it("улирал", () => expect(computePeriodDates("quarter", 2026, 2)).toEqual({ periodStart: "2026-04-01", periodEnd: "2026-06-30" }));
  it("сар (2-р сар, түр жил)", () => expect(computePeriodDates("month", 2028, 2)).toEqual({ periodStart: "2028-02-01", periodEnd: "2028-02-29" }));
  it("жил / хагас жил", () => {
    expect(computePeriodDates("year", 2026)).toEqual({ periodStart: "2026-01-01", periodEnd: "2026-12-31" });
    expect(computePeriodDates("half_year", 2026, 2)).toEqual({ periodStart: "2026-07-01", periodEnd: "2026-12-31" });
  });
  it("label", () => expect(getPeriodLabel("quarter", "2026-04-01", "2026-06-30")).toBe("2026 оны 2-р улирал"));
});
