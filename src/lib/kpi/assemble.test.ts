import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { assembleSummary } from "./assemble";
import { isKpiApplicable } from "./compute";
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

  knownBug("KPI-001", "Q-09: нийт оноонд KPI бүр дээд тал нь 120%", () => {
    const s = assembleSummary([def({ id: "a", weight: 100 })], new Map(), new Map([["a", 300]]));
    expect(s.totalScore).toBe(120);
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
