import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { checkSelfEvaluation, checkFinalize, bucketScores, splitPerformers } from "./transitions";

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
  it("initiated → wasCompleted=false", () => {
    expect(checkFinalize({ ...b, status: "initiated" })).toEqual({ ok: true, wasCompleted: false });
  });
  knownBug("EVAL-002", "Q-07: completed үнэлгээг дахин эцэслэхийг хаана (reopen-оор л)", () => {
    expect(checkFinalize({ ...b, status: "completed" }).ok).toBe(false);
  });
  knownBug("EVAL-005", "Q-07: self хүлээлгүй (initiated) шууд эцэслэхгүй", () => {
    expect(checkFinalize({ ...b, status: "initiated" }).ok).toBe(false);
  });
});

describe("Q-03/Q-06 dashboard", () => {
  it("Q-03: онооны бүлэг 0-59/60-69/70-79/80-89/90-100", () => {
    const r = bucketScores([0, 59, 60, 69, 70, 79, 80, 89, 90, 100, null]);
    expect(r.map((x) => x.count)).toEqual([2, 2, 2, 2, 2]);
  });
  it("splitPerformers: эхний 5 / үлдсэн", () => {
    const { top, bottom } = splitPerformers([1, 2, 3, 4, 5, 6, 7]);
    expect(top).toEqual([1, 2, 3, 4, 5]);
    expect(bottom).toEqual([6, 7]);
    expect(splitPerformers([1, 2]).bottom).toEqual([]);
  });
  knownBug("EVAL-004", "Q-06: Анхаарал шаардсан = оноо <60 (эрэмбийн сүүл биш)", () => {
    const list = [{ avgScore: 95 }, { avgScore: 92 }, { avgScore: 91 }, { avgScore: 90 }, { avgScore: 88 }, { avgScore: 85 }];
    expect(splitPerformers(list).bottom).toEqual([]);
  });
});
