import { describe, it, expect } from "vitest";
import { createRateLimiter } from "./rate-limit";

describe("createRateLimiter (RM-12: findWord 30 / 10 s per user)", () => {
  it("allows up to the limit per window, per key", () => {
    const allow = createRateLimiter(30, 10_000);
    const t = 1_000_000;
    for (let i = 0; i < 30; i++) expect(allow("u1", t + i)).toBe(true);
    expect(allow("u1", t + 31)).toBe(false);
    expect(allow("u2", t + 31)).toBe(true); // other players unaffected
  });

  it("a new window resets the count", () => {
    const allow = createRateLimiter(2, 10_000);
    expect(allow("u", 0)).toBe(true);
    expect(allow("u", 1)).toBe(true);
    expect(allow("u", 2)).toBe(false);
    expect(allow("u", 10_000)).toBe(true);
  });
});
