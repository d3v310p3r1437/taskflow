import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { resolveWriteMode, checkSubmit, checkEvaluate, isTargetOverdue } from "./status";
import { calcAssignmentScore } from "@/lib/utils/meeting-utils";

const base = { sessionUserId: "u1", assigneeUserId: "u1", delegatedToUserId: null, status: "assigned", editAllowed: false };

describe("writeFulfillment горим", () => {
  it("Q-49: assigned → draft бичлэг", () => {
    expect(resolveWriteMode(base)).toEqual({ ok: true, mode: "draft" });
  });
  it("мэргэжилтэнд даатгагдсан хүн бичиж чадна", () => {
    expect(resolveWriteMode({ ...base, sessionUserId: "s", delegatedToUserId: "s" })).toEqual({ ok: true, mode: "draft" });
  });
  it("бусад хүн → эрхгүй", () => {
    expect(resolveWriteMode({ ...base, sessionUserId: "x" })).toEqual({ ok: false, reason: "forbidden", error: "Энэ үйлдлийг гүйцэтгэх эрх байхгүй." });
  });
  it("evaluated + editAllowed → 1 удаагийн re-edit", () => {
    expect(resolveWriteMode({ ...base, status: "evaluated", editAllowed: true })).toEqual({ ok: true, mode: "reedit" });
  });
  it("evaluated, editAllowed=false → засах боломжгүй", () => {
    expect(resolveWriteMode({ ...base, status: "evaluated" })).toEqual({ ok: false, reason: "state", error: "Энэ төлөвт байгаа биелэлтийг засах боломжгүй." });
  });
  it("submitted → засах боломжгүй", () => {
    expect(resolveWriteMode({ ...base, status: "submitted" }).ok).toBe(false);
  });
});

describe("submitFulfillment", () => {
  const ok = { sessionUserId: "u1", assigneeUserId: "u1", status: "assigned", fulfillmentText: "бичсэн" };
  it("зөв", () => expect(checkSubmit(ok)).toEqual({ ok: true }));
  it("зөвхөн хариуцагч", () => expect(checkSubmit({ ...ok, sessionUserId: "x" }).ok).toBe(false));
  it("аль хэдийн илгээсэн", () => expect(checkSubmit({ ...ok, status: "submitted" })).toEqual({ ok: false, error: "Энэ target аль хэдийн илгээгдсэн байна." }));
  it("хоосон биелэлт", () => expect(checkSubmit({ ...ok, fulfillmentText: "  " }).ok).toBe(false));
});

describe("evaluateTarget", () => {
  it("submitted → үнэлнэ", () => expect(checkEvaluate({ status: "submitted" })).toEqual({ ok: true, isReEval: false }));
  it("evaluated → дахин үнэлнэ", () => expect(checkEvaluate({ status: "evaluated" })).toEqual({ ok: true, isReEval: true }));
  it("assigned → үнэлэхгүй", () => expect(checkEvaluate({ status: "assigned" }).ok).toBe(false));
  knownBug("MEET-007", "өөрийгөө үнэлэхийг хориглоно", () => {
    expect(checkEvaluate({ status: "submitted", evaluatorUserId: "u1", assigneeUserId: "u1" }).ok).toBe(false);
  });
});

describe("Q-51 хугацаа хэтэрсэн", () => {
  it("due < today ба үнэлэгдээгүй → хэтэрсэн", () => expect(isTargetOverdue("2026-01-01", "assigned", "2026-01-02")).toBe(true));
  it("due = today → хэтрээгүй (өдрийн төгсгөл)", () => expect(isTargetOverdue("2026-01-02", "assigned", "2026-01-02")).toBe(false));
  it("evaluated → хэтрэхгүй", () => expect(isTargetOverdue("2026-01-01", "evaluated", "2026-01-02")).toBe(false));
  it("due байхгүй → хэтрэхгүй", () => expect(isTargetOverdue(null, "assigned", "2026-01-02")).toBe(false));
});

describe("Q-04/Q-05 дундаж оноо", () => {
  it("Q-04: бүгд үнэлэгдсэн → энгийн дундаж", () => {
    expect(calcAssignmentScore([{ score: 80 }, { score: 100 }])).toBe(90);
  });
  knownBug("MEET-003", "Q-04: зөвхөн үнэлэгдсэнийг дундажлана (null = хасна)", () => {
    expect(calcAssignmentScore([{ score: null }, { score: 90 }])).toBe(90);
  });
});
