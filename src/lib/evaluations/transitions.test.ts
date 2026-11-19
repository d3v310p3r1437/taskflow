import { describe, it, expect } from "vitest";
import { checkSelfEvaluation, checkFinalize, checkReopen, checkCancel, hasOrgEvaluationManage, bucketScores, splitPerformers } from "./transitions";
import { isConsistentPeriod } from "@/lib/utils/period";

describe("self үнэлгээ", () => {
  const b = { employeeUserId: "u1", sessionUserId: "u1" };
  it("Q-07: initiated → self_evaluated", () => {
    expect(checkSelfEvaluation({ ...b, status: "initiated" })).toEqual({ ok: true, newStatus: "self_evaluated" });
  });
  it("self_evaluated → хэвээр (дахин засч болно)", () => {
    expect(checkSelfEvaluation({ ...b, status: "self_evaluated" })).toEqual({ ok: true, newStatus: "self_evaluated" });
  });
  it("Q-07: completed түгжинэ", () => {
    expect(checkSelfEvaluation({ ...b, status: "completed" }).ok).toBe(false);
  });
  it("зөвхөн тухайн ажилтан", () => {
    expect(checkSelfEvaluation({ ...b, sessionUserId: "x", status: "initiated" }).ok).toBe(false);
  });
});

describe("эцэслэх", () => {
  const b = { employeeUserId: "u1", sessionUserId: "m1" };
  it("өөрийн үнэлгээг эцэслэхгүй", () => {
    expect(checkFinalize({ status: "initiated", employeeUserId: "u1", sessionUserId: "u1" }).ok).toBe(false);
  });
  it("self_evaluated → эцэслэнэ", () => {
    expect(checkFinalize({ ...b, status: "self_evaluated" })).toEqual({ ok: true });
  });
  it("EVAL-002 · Q-07: completed үнэлгээг дахин эцэслэхийг хаана (reopen-оор л)", () => {
    expect(checkFinalize({ ...b, status: "completed" }).ok).toBe(false);
  });
  it("EVAL-005 · Q-07: self хүлээлгүй (initiated) шууд эцэслэхгүй", () => {
    expect(checkFinalize({ ...b, status: "initiated" }).ok).toBe(false);
  });
  it("EVAL-002 · reopen: зөвхөн completed → self_evaluated; эрх нь org evaluation:manage", () => {
    expect(checkReopen("completed")).toEqual({ ok: true, newStatus: "self_evaluated" });
    expect(checkReopen("self_evaluated").ok).toBe(false);
    expect(checkReopen("completed", false)).toEqual({ ok: true, newStatus: "initiated" });
    expect(hasOrgEvaluationManage(["evaluation:manage"])).toBe(true);
    expect(hasOrgEvaluationManage(["evaluation:manage:unit"])).toBe(false);
  });
  it("цуцлах: дуусаагүй үнэлгээ л; цуцалсныг self/эцэслэхгүй", () => {
    expect(checkCancel("initiated").ok).toBe(true);
    expect(checkCancel("self_evaluated").ok).toBe(true);
    expect(checkCancel("completed").ok).toBe(false);
    expect(checkCancel("cancelled").ok).toBe(false);
    expect(checkSelfEvaluation({ employeeUserId: "u1", sessionUserId: "u1", status: "cancelled" }).ok).toBe(false);
    expect(checkFinalize({ employeeUserId: "u1", sessionUserId: "m1", status: "cancelled" }).ok).toBe(false);
  });
  it("EVAL-005 · Q-07: хугацааны төрөл ↔ огноо нийцнэ", () => {
    expect(isConsistentPeriod("month", "2026-02-01", "2026-02-28")).toBe(true);
    expect(isConsistentPeriod("month", "2026-02-01", "2026-04-30")).toBe(false);
    expect(isConsistentPeriod("quarter", "2026-04-01", "2026-06-30")).toBe(true);
    expect(isConsistentPeriod("quarter", "2026-05-01", "2026-07-31")).toBe(false);
    expect(isConsistentPeriod("half_year", "2026-07-01", "2026-12-31")).toBe(true);
    expect(isConsistentPeriod("year", "2026-01-01", "2026-12-31")).toBe(true);
    expect(isConsistentPeriod("custom", "2026-03-05", "2026-03-20")).toBe(true);
    expect(isConsistentPeriod("custom", "2026-03-21", "2026-03-20")).toBe(false);
    expect(isConsistentPeriod("week", "2026-03-01", "2026-03-07")).toBe(false);
  });
});

describe("Q-03/Q-06 dashboard", () => {
  it("Q-03: онооны бүлэг 0-59/60-69/70-79/80-89/90-100", () => {
    const r = bucketScores([0, 59, 60, 69, 70, 79, 80, 89, 90, 100, null]);
    expect(r.map((x) => x.count)).toEqual([2, 2, 2, 2, 2]);
  });
  it("Q-06: Шилдэг = оноо ≥90", () => {
    const { top, bottom } = splitPerformers([{ avgScore: 90 }, { avgScore: 89.9 }, { avgScore: 59.9 }]);
    expect(top).toEqual([{ avgScore: 90 }]);
    expect(bottom).toEqual([{ avgScore: 59.9 }]);
  });
  it("EVAL-004 · Q-06: Анхаарал шаардсан = оноо <60 (эрэмбийн сүүл биш)", () => {
    const list = [{ avgScore: 95 }, { avgScore: 92 }, { avgScore: 91 }, { avgScore: 90 }, { avgScore: 88 }, { avgScore: 85 }];
    expect(splitPerformers(list).bottom).toEqual([]);
  });
});
