import { describe, expect, it } from "vitest";
import { compareWordSearchRows, computeWordSearchScoreForMode } from "./scoring";

const row = (score: number, lastFoundAt: number | null, extra: Partial<{ foundWordsCount: number; elapsedSeconds: number }> = {}) =>
  ({ score, lastFoundAt, foundWordsCount: extra.foundWordsCount ?? score, elapsedSeconds: extra.elapsedSeconds ?? 0 });

describe("race mode scoring (RM-08)", () => {
  it("score = claimed words, no time bonus", () => {
    expect(computeWordSearchScoreForMode("race", { foundWordsCount: 4, totalWordsCount: 10, elapsedSeconds: 1 }))
      .toEqual({ score: 4, baseScore: 4, timeBonus: 0, parSeconds: 0 });
  });

  it("classic mode keeps the existing formula", () => {
    expect(computeWordSearchScoreForMode("classic", { foundWordsCount: 5, totalWordsCount: 5, elapsedSeconds: 0 }).score).toBe(1200);
  });

  it("ranks by score, then the earlier last claim; players without claims last", () => {
    const rows = [row(2, 3000), row(3, 9000), row(2, 1000), row(0, null)];
    expect(rows.sort((a, b) => compareWordSearchRows("race", a, b)).map((r) => [r.score, r.lastFoundAt]))
      .toEqual([[3, 9000], [2, 1000], [2, 3000], [0, null]]);
  });

  it("classic ordering is unchanged (score, found, elapsed)", () => {
    const rows = [row(100, 1, { foundWordsCount: 1, elapsedSeconds: 50 }), row(100, 2, { foundWordsCount: 2, elapsedSeconds: 90 }), row(100, 3, { foundWordsCount: 2, elapsedSeconds: 60 })];
    expect(rows.sort((a, b) => compareWordSearchRows("classic", a, b)).map((r) => r.lastFoundAt)).toEqual([3, 2, 1]);
  });
});
