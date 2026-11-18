import { describe, it, expect } from "vitest";
import { resolveWriteMode, checkSubmit, checkEvaluate, isTargetOverdue, canViewAllMeetings, checkDeletable } from "./status";
import { calcAssignmentScore, summarizeScores } from "@/lib/utils/meeting-utils";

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
  it("MEET-007 · өөрийгөө үнэлэхийг хориглоно (хариуцагч эсвэл даатгагдсан мэргэжилтэн)", () => {
    expect(checkEvaluate({ status: "submitted", evaluatorUserId: "u1", assigneeUserId: "u1" }).ok).toBe(false);
    expect(checkEvaluate({ status: "evaluated", evaluatorUserId: "u2", assigneeUserId: "u1", delegatedToUserId: "u2" }).ok).toBe(false);
    expect(checkEvaluate({ status: "submitted", evaluatorUserId: "u3", assigneeUserId: "u1", delegatedToUserId: "u2" }).ok).toBe(true);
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
  it("MEET-003 · Q-04: зөвхөн үнэлэгдсэнийг дундажлана (null = хасна)", () => {
    expect(calcAssignmentScore([{ score: null }, { score: 90 }])).toBe(90);
  });
  it("Q-04: үнэлэгдээгүй N тусад нь; үнэлэгдсэн байхгүй бол null", () => {
    expect(summarizeScores([{ score: 80, status: "evaluated" }, { score: null, status: "submitted" }, { score: null, status: "assigned" }]))
      .toEqual({ avg: 80, evaluatedCount: 1, unevaluatedCount: 2 });
    expect(summarizeScores([{ score: null, status: "assigned" }])).toEqual({ avg: null, evaluatedCount: 0, unevaluatedCount: 1 });
    expect(calcAssignmentScore([])).toBeNull();
  });
  it("Q-04: evaluated биш төлөвтэй (хуучин оноо үлдсэн) мөрийг тооцохгүй", () => {
    expect(calcAssignmentScore([{ score: 40, status: "submitted" }, { score: 100, status: "evaluated" }])).toBe(100);
  });
});

describe("MEET-008 / MEET-004", () => {
  it("MEET-008 · үнэлэх эрхтэй хүн бүх хурлыг харна", () => {
    expect(canViewAllMeetings(["meeting:evaluate"])).toBe(true);
    expect(canViewAllMeetings(["meeting:manage"])).toBe(true);
    expect(canViewAllMeetings(["*"])).toBe(true);
    expect(canViewAllMeetings(["tasks:assign"])).toBe(false);
  });
  it("MEET-004 · Q-45: үнэлэгдсэн оноотой хурал/үүргийг устгахгүй", () => {
    expect(checkDeletable(0, "meeting")).toEqual({ ok: true });
    expect(checkDeletable(1, "meeting").ok).toBe(false);
    expect(checkDeletable(2, "assignment").ok).toBe(false);
  });
});
