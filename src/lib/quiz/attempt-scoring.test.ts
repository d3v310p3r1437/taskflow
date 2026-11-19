import { describe, it, expect } from "vitest";
import { scoreAttemptQuestions } from "./attempt-scoring";

const rows = [
  { id: "a1", questionId: "q1", selectedAnswerId: "x", points: 2 },
  { id: "a2", questionId: "q2", selectedAnswerId: "y", points: 1 },
  { id: "a3", questionId: "q3", selectedAnswerId: null, points: 1 },
];
const correct = new Map([["q1", "x"], ["q2", "z"], ["q3", "w"]]);

describe("quiz attempt scoring", () => {
  it("Q-14: зөв хариултад points-оор оноо, буруу/хоосонд 0", () => {
    const r = scoreAttemptQuestions(rows, correct, 80);
    expect(r.score).toBe(2);
    expect(r.maxScore).toBe(4);
    expect(r.updates).toEqual([
      { id: "a1", isCorrect: true, pointsEarned: 2, pointsPossible: 2, correctAnswerId: "x" },
      { id: "a2", isCorrect: false, pointsEarned: 0, pointsPossible: 1, correctAnswerId: "z" },
      { id: "a3", isCorrect: false, pointsEarned: 0, pointsPossible: 1, correctAnswerId: "w" },
    ]);
  });

  it("QUIZ-013: хувь доош тоймлогдоно, тэнцэлт яг харьцаагаар (66.67% нь 67%-ийн босгыг давахгүй)", () => {
    const r = scoreAttemptQuestions(
      [
        { id: "1", questionId: "q1", selectedAnswerId: "x", points: 1 },
        { id: "2", questionId: "q2", selectedAnswerId: "x", points: 1 },
        { id: "3", questionId: "q3", selectedAnswerId: null, points: 1 },
      ],
      new Map([["q1", "x"], ["q2", "x"], ["q3", "x"]]),
      67,
    );
    expect(r.percentage).toBe(66);
    expect(r.passed).toBe(false);
    // 159/200 = 79.5% → 80%-ийн босгыг давахгүй
    expect(scoreAttemptQuestions([{ id: "1", questionId: "q", selectedAnswerId: "x", points: 159 }, { id: "2", questionId: "r", selectedAnswerId: null, points: 41 }],
      new Map([["q", "x"], ["r", "y"]]), 80)).toMatchObject({ percentage: 79, passed: false });
    expect(scoreAttemptQuestions(rows, correct, 50).passed).toBe(true); // 50 >= 50
    expect(scoreAttemptQuestions(rows, correct, 51).passed).toBe(false);
  });

  it("Q-14: зөв хариулт тодорхойгүй асуултыг буруу гэж тооцно, maxScore-д орно", () => {
    const r = scoreAttemptQuestions(
      [{ id: "1", questionId: "q9", selectedAnswerId: "x", points: 3 }],
      new Map(),
      80,
    );
    expect(r).toMatchObject({ score: 0, maxScore: 3, percentage: 0, passed: false });
  });

});
