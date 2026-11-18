import { describe, it, expect } from "vitest";
import { excludeProtectedCombos } from "./practice-pool";

describe("practice pool (4.7 decision 5)", () => {
  it("нээлттэй жинхэнэ тестийн ангилал+түвшнийг дадлагаас хасна", () => {
    const comps = [{ categoryId: "c1", difficulty: "easy", n: 1 }, { categoryId: "c1", difficulty: "hard", n: 2 }];
    expect(excludeProtectedCombos(comps, [{ categoryId: "c1", difficulty: "easy" }])).toEqual([{ categoryId: "c1", difficulty: "hard", n: 2 }]);
    expect(excludeProtectedCombos(comps, [])).toEqual(comps);
  });
});
