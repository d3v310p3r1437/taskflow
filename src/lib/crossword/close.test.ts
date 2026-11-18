import { describe, it, expect } from "vitest";
import { draftAnswerMap } from "./close";
import { gradeCrosswordAnswers } from "./grading";
import { computeCrosswordPhase } from "./phase";
import { normalizeCrosswordStatus } from "./status";

describe("crossword close sweep (Q-17)", () => {
  const placements = [{ id: "p1", word: "АБВ" }, { id: "p2", word: "ГД" }];
  it("Q-17: бичсэн үгтэй draft-ыг бичсэн хэмжээгээр дуусгана", () => {
    expect(gradeCrosswordAnswers(placements, draftAnswerMap({ p1: "АБВ", p2: "" })).correctLettersCount).toBe(3);
  });
  // CW-002 (fixed in 4.7)
  it("CW-002: хоосон утгатай draft-тай оролдлогыг 0 оноогоор дуусгана", () => {
    expect(gradeCrosswordAnswers(placements, draftAnswerMap({ p1: "", p2: "  " })).correctLettersCount).toBe(0);
  });
  it("CW-002: draft_answers NULL оролдлогыг 0 оноогоор дуусгана", () => {
    expect(gradeCrosswordAnswers(placements, draftAnswerMap(null)).correctLettersCount).toBe(0);
  });
});

describe("crossword grading", () => {
  const placements = [{ id: "p1", word: "АБВ" }, { id: "p2", word: "ГД" }];
  it("Q-17: бүтэн зөв эсвэл 0 (хэсэгчилсэн кредитгүй), хоосон=0", () => {
    const r = gradeCrosswordAnswers(placements, new Map([["p1", "абв"], ["p2", "Г"]]));
    expect(r.totalLettersCount).toBe(5);
    expect(r.correctLettersCount).toBe(3);
    expect(r.answers.map((a) => a.isCorrect)).toEqual([true, false]);
    const empty = gradeCrosswordAnswers(placements, new Map());
    expect(empty.correctLettersCount).toBe(0);
  });
});

describe("crossword phase / status (Q-49)", () => {
  const open = new Date("2026-01-01T00:00:00Z");
  const close = new Date("2026-01-02T00:00:00Z");
  it("Q-49: closed ба draft нь огнооноос үл хамаарна", () => {
    expect(computeCrosswordPhase("closed", open, close, open)).toBe("closed");
    expect(computeCrosswordPhase("draft", open, close, open)).toBe("draft");
  });
  it("Q-17: published дотор бүртгэл → тоглолт фаз", () => {
    expect(computeCrosswordPhase("published", open, close, new Date("2025-12-31T00:00:00Z"))).toBe("registration_not_started");
    expect(computeCrosswordPhase("published", open, close, new Date("2026-01-01T12:00:00Z"))).toBe("registration");
    expect(computeCrosswordPhase("published", open, close, close)).toBe("playing");
    expect(computeCrosswordPhase("published", null, null, close)).toBe("registration");
  });
  it("Q-49: үл мэдэгдэх төлөв draft болно", () => {
    expect(normalizeCrosswordStatus("weird")).toBe("draft");
    expect(normalizeCrosswordStatus("closed")).toBe("closed");
  });
});
