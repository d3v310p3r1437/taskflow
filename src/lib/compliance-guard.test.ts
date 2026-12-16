import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("@/db", () => ({ db: {} }));

const mocks = vi.hoisted(() => ({
  getOrgModules: vi.fn(),
  getUserComplianceQuizzes: vi.fn(),
  getCompositionShortfalls: vi.fn(),
}));
vi.mock("@/lib/modules/state", () => ({ getOrgModules: mocks.getOrgModules }));
vi.mock("@/lib/quiz/compliance-audience", () => ({ getUserComplianceQuizzes: mocks.getUserComplianceQuizzes }));
vi.mock("@/lib/quiz/feasibility", () => ({ getCompositionShortfalls: mocks.getCompositionShortfalls }));

import { isComplianceExempt, checkComplianceGate } from "./compliance-guard";
import { MODULE_KEYS } from "@/lib/modules/registry";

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

describe("checkComplianceGate × RM-23 quiz module", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.getUserComplianceQuizzes.mockResolvedValue([
      { id: "q1", title: "Заавал тест", dueAt: new Date(Date.now() - 86_400_000) },
    ]);
    mocks.getCompositionShortfalls.mockResolvedValue([]);
  });

  it("quiz модуль унтраалттай бол хугацаа хэтэрсэн тест байсан ч түгжихгүй (null)", async () => {
    mocks.getOrgModules.mockResolvedValue(new Set(MODULE_KEYS.filter((k) => k !== "quiz")));
    expect(await checkComplianceGate("u-off", "org-off")).toBeNull();
    expect(mocks.getUserComplianceQuizzes).not.toHaveBeenCalled();
  });

  it("quiz модуль асаалттай бол хугацаа хэтэрсэн, тэнцээгүй тест түгжинэ", async () => {
    mocks.getOrgModules.mockResolvedValue(new Set(MODULE_KEYS));
    // passed-attempt query: db stub-ийг энэ тестэд л бөглөнө
    const dbMod = (await import("@/db")) as unknown as { db: Record<string, unknown> };
    const chain = { from: () => chain, where: () => Promise.resolve([]) };
    dbMod.db.select = () => chain;
    expect(await checkComplianceGate("u-on", "org-on")).toEqual({ quizId: "q1", title: "Заавал тест" });
  });
});
