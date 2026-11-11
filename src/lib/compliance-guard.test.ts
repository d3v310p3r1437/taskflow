import { describe, it, expect, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));

import { isComplianceExempt } from "./compliance-guard";

describe("compliance gate exemption (Q-26)", () => {
  it("Q-26: super-admin (*) чөлөөлөгдөнө", () => {
    expect(isComplianceExempt(["*"])).toBe(true);
  });
  it("Q-26: quiz:manage ба organizations:update чөлөөлөгдөнө", () => {
    expect(isComplianceExempt(["quiz:manage"])).toBe(true);
    expect(isComplianceExempt(["tasks:read", "organizations:update"])).toBe(true);
  });
  it("Q-26: энгийн ажилтан (quiz:take) чөлөөлөгдөхгүй", () => {
    expect(isComplianceExempt(["quiz:take"])).toBe(false);
    expect(isComplianceExempt([])).toBe(false);
  });
});
