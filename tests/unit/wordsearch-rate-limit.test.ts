import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";

// RM-12: the findWord rate limit must sit in findWord itself (a review caught it pasted into
// the neighbouring getWordSearchPlayGrid, which shares the same `const userId` line).
const src = readFileSync("src/server/actions/wordsearch-play.ts", "utf8");

function body(name: string): string {
  const start = src.indexOf(`export async function ${name}(`);
  expect(start, name).toBeGreaterThanOrEqual(0);
  const next = src.indexOf("\nexport async function ", start + 1);
  return src.slice(start, next < 0 ? undefined : next);
}

describe("RM-12: findWord rate limit placement", () => {
  it("findWord checks the limiter before touching the DB", () => {
    const b = body("findWord");
    const guard = b.indexOf("findWordAllowed(userId)");
    expect(guard).toBeGreaterThan(0);
    expect(guard).toBeLessThan(b.indexOf("await db"));
  });

  it("no other action consumes the findWord budget", () => {
    for (const name of ["getWordSearchPlayGrid", "startWordSearchAttempt", "submitWordSearchAttempt"]) {
      expect(body(name)).not.toContain("findWordAllowed(");
    }
  });
});
