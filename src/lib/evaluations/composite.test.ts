import { describe, it, expect } from "vitest";
import {
  DEFAULT_GRADES, DEFAULT_WEIGHTS, compositeScore, gradeFor, gradeScaleProblems, needsDeviationReason,
  planFulfillmentPct, weightsProblem, withDisabledCriteria,
} from "./composite";
import { MODULE_KEYS } from "@/lib/modules/registry";

describe("RM-01b composite score", () => {
  it("caps each item at 100% before averaging", () => {
    expect(planFulfillmentPct([{ planId: "p", weight: null, pct: 150 }, { planId: "p", weight: null, pct: 50 }])).toBe(75);
    expect(planFulfillmentPct([])).toBeNull();
  });
  it("weighted plans use item weights; plans are averaged equally", () => {
    expect(planFulfillmentPct([{ planId: "w", weight: 0.75, pct: 100 }, { planId: "w", weight: 0.25, pct: 0 }])).toBe(75);
    expect(planFulfillmentPct([
      { planId: "w", weight: 0.75, pct: 100 }, { planId: "w", weight: 0.25, pct: 0 },
      { planId: "u", weight: null, pct: 40 }, { planId: "u", weight: null, pct: 60 }, { planId: "u", weight: null, pct: 80 },
    ])).toBe(67.5);
  });
  it("weights 70/30 when both parts exist", () => {
    const r = compositeScore({ plan_fulfillment: 80, meeting_assignments: 90 }, DEFAULT_WEIGHTS, DEFAULT_GRADES);
    expect(r.score).toBe(83);
    expect(r.grade).toBe("B");
    expect(r.redistributed).toBe(false);
  });
  it("redistributes a missing part's weight", () => {
    const r = compositeScore({ plan_fulfillment: 72, meeting_assignments: null }, DEFAULT_WEIGHTS, DEFAULT_GRADES);
    expect(r.score).toBe(72);
    expect(r.redistributed).toBe(true);
    expect(r.parts.find((p) => p.key === "plan_fulfillment")!.effectiveWeight).toBe(100);
  });
  it("no data → no suggestion", () => {
    expect(compositeScore({ plan_fulfillment: null, meeting_assignments: null }, DEFAULT_WEIGHTS, DEFAULT_GRADES).score).toBeNull();
  });
  it("grades by band and requires a reason beyond ±10", () => {
    expect(gradeFor(89.6, DEFAULT_GRADES)).toBe("A");
    expect(gradeFor(59, DEFAULT_GRADES)).toBe("F");
    expect(needsDeviationReason(70, 80)).toBe(false);
    expect(needsDeviationReason(69, 80)).toBe(true);
    expect(needsDeviationReason(10, null)).toBe(false);
  });
  it("validates weights and the grade scale", () => {
    expect(weightsProblem(DEFAULT_WEIGHTS)).toBeNull();
    expect(weightsProblem({ plan_fulfillment: 60, meeting_assignments: 30 })).toMatch(/100/);
    expect(gradeScaleProblems(DEFAULT_GRADES)).toEqual({ errors: [], warnings: [] });
    const bad = gradeScaleProblems([{ grade: "A", min: 85, max: 100 }, { grade: "B", min: 80, max: 86 }, { grade: "C", min: 50, max: 70 }]);
    expect(bad.errors.length).toBe(1);
    expect(bad.warnings.length).toBe(2);
  });
});

describe("RM-23: criteria of a disabled module", () => {
  const all = new Set(MODULE_KEYS);
  it("plans унтраалттай → plan_fulfillment null, жин нь бусад руу хуваарилагдана", () => {
    const values = withDisabledCriteria({ plan_fulfillment: 80, meeting_assignments: 90 }, new Set(MODULE_KEYS.filter((k) => k !== "plans")));
    expect(values).toEqual({ plan_fulfillment: null, meeting_assignments: 90 });
    const r = compositeScore(values, DEFAULT_WEIGHTS, DEFAULT_GRADES);
    expect(r.redistributed).toBe(true);
    expect(r.score).toBe(90);
  });
  it("meetings унтраалттай → meeting_assignments null", () => {
    expect(withDisabledCriteria({ plan_fulfillment: 80, meeting_assignments: 90 }, new Set(MODULE_KEYS.filter((k) => k !== "meetings"))))
      .toEqual({ plan_fulfillment: 80, meeting_assignments: null });
  });
  it("бүгд асаалттай → утга хэвээр", () => {
    expect(withDisabledCriteria({ plan_fulfillment: 80, meeting_assignments: 90 }, all)).toEqual({ plan_fulfillment: 80, meeting_assignments: 90 });
  });
});
