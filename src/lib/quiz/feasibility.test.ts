import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { findShortfalls } from "./feasibility";

describe("QUIZ-009 composition feasibility", () => {
  it("найрлага бүрийг тусад нь шалгана (нийт хүрэлцсэн ч нэг нь дутвал дутуу)", () => {
    const comps = [
      { quizId: "q", title: "T", categoryId: "c1", difficulty: "easy", questionCount: 3 },
      { quizId: "q", title: "T", categoryId: "c2", difficulty: "hard", questionCount: 2 },
    ];
    const r = findShortfalls(comps, new Map([["c1:easy", 10], ["c2:hard", 1]]));
    expect(r).toEqual([{ quizId: "q", title: "T", categoryId: "c2", difficulty: "hard", need: 2, have: 1 }]);
    expect(findShortfalls(comps, new Map([["c1:easy", 3], ["c2:hard", 2]]))).toEqual([]);
  });
});
