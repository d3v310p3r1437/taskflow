import { describe, it, expect } from "vitest";
import { puzzleFormSchema } from "./wordsearch";

const base = {
  title: "Тест", gridRows: 10, gridCols: 10, language: "mn", wordCount: 5,
  wordSource: "collect", audienceType: "all",
};

describe("puzzleFormSchema collect limits (RM-10b)", () => {
  it("defaults to 3–5 words per participant", () => {
    const res = puzzleFormSchema.safeParse(base);
    expect(res.success && [res.data.collectMinWords, res.data.collectMaxWords]).toEqual([3, 5]);
  });

  it("accepts an exact count (min = max) within 1–10", () => {
    expect(puzzleFormSchema.safeParse({ ...base, collectMinWords: 4, collectMaxWords: 4 }).success).toBe(true);
    expect(puzzleFormSchema.safeParse({ ...base, collectMinWords: "1", collectMaxWords: "10" }).success).toBe(true);
  });

  it("rejects out-of-range values and max below min", () => {
    expect(puzzleFormSchema.safeParse({ ...base, collectMinWords: 0 }).success).toBe(false);
    expect(puzzleFormSchema.safeParse({ ...base, collectMaxWords: 11 }).success).toBe(false);
    const res = puzzleFormSchema.safeParse({ ...base, collectMinWords: 5, collectMaxWords: 3 });
    expect(res.success).toBe(false);
    if (!res.success) expect(res.error.issues[0].path).toEqual(["collectMaxWords"]);
  });
});
