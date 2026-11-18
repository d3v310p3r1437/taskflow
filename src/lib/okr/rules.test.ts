import { describe, it, expect } from "vitest";
import {
  checkCycleTransition, checkReopenCycle, checkObjectiveStatusChange, checkDeleteKeyResult,
  okrReportScope, leafProgressValues,
} from "./rules";

describe("OKR-001: мөчлөгийн шилжилт", () => {
  it("draft → active → closed", () => {
    expect(checkCycleTransition("draft", "active", 0).ok).toBe(true);
    expect(checkCycleTransition("active", "closed", 0).ok).toBe(true);
  });
  it("closed → active зөвхөн reopen-оор; буруу шилжилт үгүй", () => {
    expect(checkCycleTransition("closed", "active", 0).ok).toBe(false);
    expect(checkCycleTransition("draft", "closed", 0).ok).toBe(false);
    expect(checkCycleTransition("active", "active", 0).ok).toBe(false);
  });
  it("нэг л идэвхтэй мөчлөг", () => {
    expect(checkCycleTransition("draft", "active", 1).ok).toBe(false);
    expect(checkReopenCycle("closed", 1).ok).toBe(false);
    expect(checkReopenCycle("closed", 0).ok).toBe(true);
    expect(checkReopenCycle("active", 0).ok).toBe(false);
  });
});

describe("OKR-002", () => {
  it("ижил төлөв рүү бичихгүй", () => {
    expect(checkObjectiveStatusChange("active", "active").ok).toBe(false);
    expect(checkObjectiveStatusChange("active", "achieved").ok).toBe(true);
  });
  it("check-in түүхтэй KR устгахгүй", () => {
    expect(checkDeleteKeyResult(0).ok).toBe(true);
    expect(checkDeleteKeyResult(3).ok).toBe(false);
  });
});

describe("OKR тайлан", () => {
  it("D-28: hr:read OKR тайлангийн эрх биш; okr:read(:unit)", () => {
    expect(okrReportScope(["hr:read"], false)).toBe("self");
    expect(okrReportScope(["okr:read"], false)).toBe("org");
    expect(okrReportScope(["okr:read:unit"], false)).toBe("unit");
    expect(okrReportScope(["okr:manage:unit"], false)).toBe("unit");
    expect(okrReportScope([], true)).toBe("org");
  });
  it("OKR-005: дундажид зөвхөн навч зорилго", () => {
    const leafA = { progress: 80, children: [] };
    const leafB = { progress: 40, children: [] };
    const parent = { progress: 60, children: [leafA, leafB] };
    expect(leafProgressValues([parent, leafA, leafB])).toEqual([80, 40]);
  });
});
