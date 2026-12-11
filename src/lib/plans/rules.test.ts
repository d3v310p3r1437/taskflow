import { describe, it, expect } from "vitest";
import {
  planPeriodDates, planPeriodLabel, fulfillmentPercentage, weightProblems, checkPlanTransition,
  checkItemEdit, checkReport, checkReview, itemStatusAfter,
} from "./rules";

describe("plan periods", () => {
  it("year / quarter / month (leap February)", () => {
    expect(planPeriodDates("yearly", 2026)).toEqual({ start: "2026-01-01", end: "2026-12-31" });
    expect(planPeriodDates("quarterly", 2026, 3)).toEqual({ start: "2026-07-01", end: "2026-09-30" });
    expect(planPeriodDates("monthly", 2028, null, 2)).toEqual({ start: "2028-02-01", end: "2028-02-29" });
    expect(planPeriodLabel("quarterly", 2026, 4)).toBe("2026 IV улирал");
  });
});

describe("fulfillment %", () => {
  it("auto from a numeric target, capped at 200", () => {
    expect(fulfillmentPercentage(80, 60, null)).toEqual({ ok: true, pct: 75 });
    expect(fulfillmentPercentage(10, 50, null)).toEqual({ ok: true, pct: 200 });
    expect(fulfillmentPercentage(3, 1, 99)).toEqual({ ok: true, pct: 33.33 }); // manual ignored
    expect(fulfillmentPercentage(10, null, 50).ok).toBe(false);
  });
  it("manual without a target", () => {
    expect(fulfillmentPercentage(null, null, 85.5)).toEqual({ ok: true, pct: 85.5 });
    expect(fulfillmentPercentage(null, null, null).ok).toBe(false);
    expect(fulfillmentPercentage(null, null, 201).ok).toBe(false);
  });
});

describe("weights (Phase 3B)", () => {
  it("every sibling group sums to 100", () => {
    expect(weightProblems([
      { id: "a", parentId: null, weight: 60 }, { id: "b", parentId: null, weight: 40 },
      { id: "c", parentId: "a", weight: 50 }, { id: "d", parentId: "a", weight: 49.5 },
    ])).toEqual([{ parentId: "a", sum: 99.5 }]);
    expect(weightProblems([{ id: "a", parentId: null, weight: 33.33 }, { id: "b", parentId: null, weight: 66.67 }])).toEqual([]);
  });
});

describe("transitions", () => {
  const ok = { itemCount: 2, usesWeighting: true, weightProblemCount: 0, unassignedCount: 0 };
  it("draft → active needs items, owners, weights", () => {
    expect(checkPlanTransition("draft", "active", ok).ok).toBe(true);
    expect(checkPlanTransition("draft", "active", { ...ok, itemCount: 0 }).ok).toBe(false);
    expect(checkPlanTransition("draft", "active", { ...ok, unassignedCount: 1 }).ok).toBe(false);
    expect(checkPlanTransition("draft", "active", { ...ok, weightProblemCount: 1 }).ok).toBe(false);
    expect(checkPlanTransition("draft", "active", { ...ok, usesWeighting: false, weightProblemCount: 1 }).ok).toBe(true);
  });
  it("no way back, no skipping", () => {
    expect(checkPlanTransition("active", "closed", ok).ok).toBe(true);
    expect(checkPlanTransition("closed", "active", ok).ok).toBe(false);
    expect(checkPlanTransition("draft", "closed", ok).ok).toBe(false);
  });
  it("items, reports, reviews", () => {
    expect(checkItemEdit("active", "edit").ok).toBe(true);
    expect(checkItemEdit("active", "delete").ok).toBe(false);
    expect(checkItemEdit("closed", "edit").ok).toBe(false);
    expect(checkReport("draft", null).ok).toBe(false);
    expect(checkReport("active", "submitted").ok).toBe(false);
    expect(checkReport("active", "draft").ok).toBe(true);
    expect(checkReview("approved").ok).toBe(false);
    expect(itemStatusAfter("approved", 100, "in_progress")).toBe("done");
    expect(itemStatusAfter("approved", 80, "in_progress")).toBe("in_progress");
    expect(itemStatusAfter("submitted", 50, "not_started")).toBe("in_progress");
  });
});

import { planItemSchema } from "@/lib/validators/plans";
describe("plan item validator", () => {
  const base = { planId: "00000000-0000-4000-8000-000000000000", title: "x" };
  it("dueDate must be a real date; empty optionals become null", () => {
    expect(planItemSchema.safeParse({ ...base, dueDate: "2026-02-30" }).success).toBe(false);
    const ok = planItemSchema.safeParse({ ...base, dueDate: "2028-02-29", targetValue: "", ownerId: "" });
    expect(ok.success && ok.data.targetValue === null && ok.data.ownerId === null && ok.data.dueDate === "2028-02-29").toBe(true);
  });
});
