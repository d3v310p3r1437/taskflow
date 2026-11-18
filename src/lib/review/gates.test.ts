import { describe, it, expect } from "vitest";
import {
  isGroupHidden, isTextGateMet, checkStartCycle, checkCloseCycle, checkAnswersComplete, checkResultVisible,
  effectiveMinResponses, isCompetencyGroupHidden, peerShortageWarning, checkCompetencyEditable,
} from "./gates";

describe("Q-15 нууцлалын босго", () => {
  it("peer/report: submitted < min → нуух", () => {
    expect(isGroupHidden("peer", 2, 3)).toBe(true);
    expect(isGroupHidden("report", 3, 3)).toBe(false);
  });
  it("self/manager нээлттэй (нэртэй)", () => {
    expect(isGroupHidden("manager", 1, 3)).toBe(false);
    expect(isGroupHidden("self", 0, 3)).toBe(false);
  });
  it("R360-003 · Q-15: текстийн хаалганд менежер тоологдохгүй (нэргүй бүлгийн доод хязгаар 3)", () => {
    expect(isTextGateMet({ manager: 1, peer: 1, report: 1 }, 3)).toBe(false);
    expect(isTextGateMet({ manager: 0, peer: 3, report: 0 }, 3)).toBe(true);
    expect(isTextGateMet({ manager: 5, peer: 2, report: 2 }, 3)).toBe(false);
  });
  it("R360-003: мөчлөгийн босго хэзээ ч 3-аас бага биш", () => {
    expect(effectiveMinResponses(2)).toBe(3);
    expect(effectiveMinResponses(5)).toBe(5);
  });
  it("R360-006: ур чадвар тус бүрийн хариултын тоогоор", () => {
    expect(isCompetencyGroupHidden("peer", false, 2, 3)).toBe(true);
    expect(isCompetencyGroupHidden("peer", false, 3, 3)).toBe(false);
    expect(isCompetencyGroupHidden("peer", true, 5, 3)).toBe(true);
    expect(isCompetencyGroupHidden("manager", false, 1, 3)).toBe(false);
  });
});

describe("Q-16 / Q-49 мөчлөгийн шилжилт", () => {
  it("draft + subject ≥1 → эхлүүлнэ", () => expect(checkStartCycle("draft", 2)).toEqual({ ok: true }));
  it("draft биш → алдаа", () => expect(checkStartCycle("active", 2).ok).toBe(false));
  it("subject 0 → алдаа", () => expect(checkStartCycle("draft", 0)).toEqual({ ok: false, error: "Үнэлэгдэх ажилтангүй мөчлөг эхлүүлэх боломжгүй." }));
  it("R360-004 · Q-16: удирдлагагүй subject-тэй эхлүүлэхгүй; peer дутуу бол анхааруулга", () => {
    expect(checkStartCycle("draft", 2, ["Бат"]).ok).toBe(false);
    expect(peerShortageWarning([], 3)).toBeUndefined();
    expect(peerShortageWarning(["Бат"], 3)).toMatch(/Бат/);
  });
  it("R360-006: идэвхтэй мөчлөгт ур чадвар засахгүй", () => {
    expect(checkCompetencyEditable(0).ok).toBe(true);
    expect(checkCompetencyEditable(1).ok).toBe(false);
  });
  it("active → хаана", () => expect(checkCloseCycle("active")).toEqual({ ok: true }));
  it("R360-001: үр дүн зөвхөн хаагдсан мөчлөгт", () => {
    expect(checkResultVisible("closed")).toEqual({ ok: true });
    expect(checkResultVisible("active").ok).toBe(false);
    expect(checkResultVisible("draft").ok).toBe(false);
  });
  it("closed/draft хаахгүй", () => { expect(checkCloseCycle("closed").ok).toBe(false); expect(checkCloseCycle("draft").ok).toBe(false); });
});

describe("submitReview бүрэн байдал", () => {
  const ids = new Set(["a", "b"]);
  it("бүгд 1–5 → ok", () => expect(checkAnswersComplete(ids, new Map([["a", 1], ["b", 5]]), 1, 5)).toEqual({ ok: true }));
  it("дутуу → алдаа", () => expect(checkAnswersComplete(ids, new Map([["a", 3]]), 1, 5).ok).toBe(false));
  it("муж хэтэрсэн → алдаа", () => expect(checkAnswersComplete(ids, new Map([["a", 3], ["b", 6]]), 1, 5).ok).toBe(false));
});
