import { describe, expect, it } from "vitest";
import { scoreGrade, scoreTextClass } from "./grade";

describe("Q-03 grade scale A–F 90/80/70/60", () => {
  it("boundaries are inclusive", () => {
    expect(scoreGrade(100).grade).toBe("A");
    expect(scoreGrade(90).grade).toBe("A");
    expect(scoreGrade(89.99).grade).toBe("B");
    expect(scoreGrade(80).grade).toBe("B");
    expect(scoreGrade(79).grade).toBe("C");
    expect(scoreGrade(70).grade).toBe("C");
    expect(scoreGrade(69).grade).toBe("D");
    expect(scoreGrade(60).grade).toBe("D");
    expect(scoreGrade(59.9).grade).toBe("F");
    expect(scoreGrade(0).grade).toBe("F");
  });
  it("EVAL-003: the same score has the same label everywhere (75 = C)", () => {
    expect(scoreGrade(75).label).toBe("Дундаж");
  });
  it("missing score is muted", () => {
    expect(scoreTextClass(null)).toBe("text-muted-foreground");
    expect(scoreTextClass(undefined)).toBe("text-muted-foreground");
  });
});
