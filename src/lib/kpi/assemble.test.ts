import { describe, it, expect } from "vitest";
import { assembleSummary } from "./assemble";
import { isKpiApplicable, notEmployedInPeriod } from "./compute";
import { isStandardKpiPeriod } from "./period";
import { gradeForFulfillment } from "./metric-defs";
import type { KpiDefinition } from "@/db/schema/kpi";

function def(p: Partial<KpiDefinition> & { id: string }): KpiDefinition {
  return {
    name: p.id, description: null, source: "manual", autoMetric: null, unit: "percent",
    targetValue: "100", weight: 10, scopeType: "all", scopeId: null,
    ...p,
  } as unknown as KpiDefinition;
}

describe("KPI assembleSummary", () => {
  it("Q-09: fulfillment = actual/target, 1 орон", () => {
    const s = assembleSummary([def({ id: "a", targetValue: "3" })], new Map(), new Map([["a", 1]]));
    expect(s.items[0].fulfillmentPct).toBe(33.3);
  });

  it("Q-09: мөрөнд бодит % (120%-иас хэтэрсэн ч мөрөнд тайрахгүй)", () => {
    const s = assembleSummary([def({ id: "a" })], new Map(), new Map([["a", 300]]));
    expect(s.items[0].fulfillmentPct).toBe(300);
  });

  it("Q-09: жинтэй дундаж (fulfillment-тэй, жин>0)", () => {
    const s = assembleSummary(
      [def({ id: "a", weight: 30 }), def({ id: "b", weight: 70 })],
      new Map(),
      new Map([["a", 100], ["b", 50]]),
    );
    expect(s.totalScore).toBe(65);
  });

  it("Q-10: manual утга байхгүй → hasValue=false, нийт оноонд ордоггүй", () => {
    const s = assembleSummary([def({ id: "a" }), def({ id: "b" })], new Map(), new Map([["a", 80]]));
    expect(s.items[1].hasValue).toBe(false);
    expect(s.totalScore).toBe(80);
  });

  it("Q-09: Σжин=0 → totalScore null", () => {
    const s = assembleSummary([def({ id: "a", weight: 0 })], new Map(), new Map([["a", 90]]));
    expect(s.totalScore).toBeNull();
    expect(s.totalGrade).toBeNull();
  });

  it("Q-03: KPI зэрэглэл ногоон/шар/улаан босго 100/80", () => {
    expect(gradeForFulfillment(100)).toBe("green");
    expect(gradeForFulfillment(99.9)).toBe("amber");
    expect(gradeForFulfillment(80)).toBe("amber");
    expect(gradeForFulfillment(79.9)).toBe("red");
    expect(gradeForFulfillment(null)).toBeNull();
  });

  it("KPI-007 (одоогийн байдал): auto actual null → fulfillment null", () => {
    const s = assembleSummary([def({ id: "a", source: "auto", autoMetric: "quiz_avg" })], new Map([["a", null]]), new Map());
    expect(s.items[0].fulfillmentPct).toBeNull();
  });

  it("KPI-001 · Q-09: нийт оноонд KPI бүр дээд тал нь 120%", () => {
    const s = assembleSummary([def({ id: "a", weight: 100 })], new Map(), new Map([["a", 300]]));
    expect(s.totalScore).toBe(120);
    expect(s.items[0].fulfillmentPct).toBe(300);
  });
  it("KPI-001 · хэт өндөр нэг KPI бусдын дутууг нуухгүй", () => {
    const s = assembleSummary(
      [def({ id: "a", weight: 50, targetValue: "1" }), def({ id: "b", weight: 50 })],
      new Map(), new Map([["a", 10], ["b", 40]]),
    );
    expect(s.totalScore).toBe(80); // (120 + 40) / 2, not (1000 + 40) / 2
  });
  it("Q-09: Σжин ≠ 100 бол анхааруулга", () => {
    expect(assembleSummary([def({ id: "a", weight: 30 }), def({ id: "b", weight: 70 })], new Map(), new Map()).weightWarning).toBe(false);
    const s = assembleSummary([def({ id: "a", weight: 30 })], new Map(), new Map());
    expect(s.weightWarning).toBe(true);
    expect(s.weightSum).toBe(30);
  });
  it("KPI-007: профайлгүй эсвэл хугацааны дараа ажилд орсон бол өгөгдөлгүй", () => {
    expect(notEmployedInPeriod(false, null, "2026-03-31")).toBe(true);
    expect(notEmployedInPeriod(true, "2026-04-01", "2026-03-31")).toBe(true);
    expect(notEmployedInPeriod(true, "2026-03-31", "2026-03-31")).toBe(false);
    expect(notEmployedInPeriod(true, null, "2026-03-31")).toBe(false);
  });
  it("KPI-002 · Q-10: гар утга зөвхөн бүтэн сар/улирал/жил", () => {
    expect(isStandardKpiPeriod("2026-03-01", "2026-03-31")).toBe(true);
    expect(isStandardKpiPeriod("2026-01-01", "2026-03-31")).toBe(true);
    expect(isStandardKpiPeriod("2026-01-01", "2026-12-31")).toBe(true);
    expect(isStandardKpiPeriod("2026-01-01", "2026-06-30")).toBe(false); // хагас жил биш
    expect(isStandardKpiPeriod("2026-03-05", "2026-03-31")).toBe(false);
    expect(isStandardKpiPeriod("2026-02-01", "2026-03-31")).toBe(false);
  });
});

describe("isKpiApplicable (Q-31)", () => {
  it("scope all/user/position", () => {
    expect(isKpiApplicable({ scopeType: "all", scopeId: null }, null, "u1")).toBe(true);
    expect(isKpiApplicable({ scopeType: "user", scopeId: "u1" }, null, "u1")).toBe(true);
    expect(isKpiApplicable({ scopeType: "user", scopeId: "u2" }, null, "u1")).toBe(false);
    expect(isKpiApplicable({ scopeType: "position", scopeId: "p1" }, "p1", "u1")).toBe(true);
    expect(isKpiApplicable({ scopeType: "position", scopeId: "p1" }, null, "u1")).toBe(false);
  });
});
