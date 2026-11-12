import { describe, expect, it } from "vitest";
import { mayRevealAnswers, type AnswerRevealInput } from "./answer-reveal";

const now = new Date("2026-11-12T10:00:00Z");
const base: AnswerRevealInput = {
  resultVisibility: "answers",
  mode:             "standard",
  status:           "published",
  maxAttempts:      3,
  availableTo:      new Date("2026-11-20T00:00:00Z"),
  completedCount:   1,
  now,
};

describe("mayRevealAnswers (QUIZ-002)", () => {
  it("оролдлого үлдсэн, тэнцээгүй, цонх нээлттэй → зөв хариулт ил гаргахгүй", () => {
    expect(mayRevealAnswers(base)).toBe(false);
  });
  it("оролдлого дууссан → ил гаргана", () => {
    expect(mayRevealAnswers({ ...base, completedCount: 3 })).toBe(true);
  });
  it("D-22: тэнцсэн ч оролдлого үлдсэн, тест нээлттэй бол ил гаргахгүй", () => {
    expect(mayRevealAnswers({ ...base, completedCount: 1 })).toBe(false);
  });
  it("цонх хаагдсан эсвэл тест хаагдсан → ил гаргана", () => {
    expect(mayRevealAnswers({ ...base, availableTo: new Date("2026-11-01T00:00:00Z") })).toBe(true);
    expect(mayRevealAnswers({ ...base, status: "closed" })).toBe(true);
  });
  it("resultVisibility ≠ answers → хэзээ ч ил гаргахгүй", () => {
    expect(mayRevealAnswers({ ...base, resultVisibility: "score", completedCount: 3 })).toBe(false);
  });
  it("заавал тест (хязгааргүй оролдлого): зөвхөн тест хаагдсаны дараа", () => {
    expect(mayRevealAnswers({ ...base, mode: "compliance", completedCount: 5 })).toBe(false);
    expect(mayRevealAnswers({ ...base, mode: "compliance", status: "closed" })).toBe(true);
  });
});
