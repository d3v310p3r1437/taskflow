import { describe, it, expect, vi } from "vitest";

vi.mock("@/db", () => ({ db: {} }));

import { isComplianceExempt } from "./compliance-guard";

describe("compliance gate exemption (Q-26)", () => {
  it("Q-26: super-admin (*) чөлөөлөгдөнө", () => {
    expect(isComplianceExempt(["*"])).toBe(true);
  });
  it("Q-26/Q-21: quiz:manage ба compliance:exempt чөлөөлөгдөнө; organizations:update тэмдэг биш", () => {
    expect(isComplianceExempt(["quiz:manage"])).toBe(true);
    expect(isComplianceExempt(["compliance:exempt"])).toBe(true);
    expect(isComplianceExempt(["organizations:update"])).toBe(false);
  });
  it("Q-26: энгийн ажилтан (quiz:take) чөлөөлөгдөхгүй", () => {
    expect(isComplianceExempt(["quiz:take"])).toBe(false);
    expect(isComplianceExempt([])).toBe(false);
  });
});
