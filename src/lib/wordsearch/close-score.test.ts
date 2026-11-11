import { describe, it, expect } from "vitest";
import { computeWordSearchScore } from "./scoring";
import { computeWordSearchPhase } from "./phase";

describe("wordsearch scoring (Q-17: хаахад бүх in_progress оноо авна)", () => {
  it("Q-17: нэг үг олоогүй бол 0 оноо, бонусгүй", () => {
    expect(computeWordSearchScore({ foundWordsCount: 0, totalWordsCount: 5, elapsedSeconds: 1 }))
      .toMatchObject({ score: 0, timeBonus: 0 });
  });
  it("Q-17: олсон хэмжээгээр суурь оноо, par дотор бонус", () => {
    const r = computeWordSearchScore({ foundWordsCount: 5, totalWordsCount: 5, elapsedSeconds: 0 });
    expect(r.baseScore).toBe(1000);
    expect(r.timeBonus).toBe(200);
    const slow = computeWordSearchScore({ foundWordsCount: 1, totalWordsCount: 4, elapsedSeconds: 9999 });
    expect(slow).toMatchObject({ baseScore: 250, timeBonus: 0, score: 250 });
  });
  it("Q-17: тооцоо хийх үгийн тоо 0 бол 0", () => {
    expect(computeWordSearchScore({ foundWordsCount: 0, totalWordsCount: 0, elapsedSeconds: 0 }).score).toBe(0);
  });
});

describe("wordsearch phase", () => {
  const open = new Date("2026-01-01T00:00:00Z");
  const close = new Date("2026-01-02T00:00:00Z");
  it("Q-17: crossword-тай ижил фазын дүрэм", () => {
    expect(computeWordSearchPhase("closed", open, close, open)).toBe("closed");
    expect(computeWordSearchPhase("published", open, close, new Date("2026-01-01T12:00:00Z"))).toBe("registration");
    expect(computeWordSearchPhase("published", open, close, close)).toBe("playing");
  });
});
