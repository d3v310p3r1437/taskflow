import { describe, expect, it } from "vitest";
import { WORDSEARCH_FOUND_COLORS, foundCellClass } from "@/lib/wordsearch/colors";

// U-15: overlapping found words keep the earlier word visible as an outer ring.
describe("foundCellClass", () => {
  it("single word: fill + border only", () => {
    expect(foundCellClass([1])).toBe(WORDSEARCH_FOUND_COLORS[1]);
  });
  it("overlap: latest fill, previous word as ring", () => {
    const cls = foundCellClass([0, 2]);
    expect(cls).toContain(WORDSEARCH_FOUND_COLORS[2]);
    expect(cls).toContain("ring-2 ring-success");
    expect(cls).toContain("z-10");
  });
  it("wraps color indexes", () => {
    expect(foundCellClass([WORDSEARCH_FOUND_COLORS.length])).toBe(WORDSEARCH_FOUND_COLORS[0]);
  });
});
