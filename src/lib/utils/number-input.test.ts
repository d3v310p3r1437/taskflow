import { describe, expect, it } from "vitest";
import { caretAfter, groupNumber, toRawNumber } from "./number-input";

describe("number input", () => {
  it("strips separators, currency and letters", () => {
    expect(toRawNumber("1,500,000")).toBe("1500000");
    expect(toRawNumber("1 500 000 ₮")).toBe("1500000");
    expect(toRawNumber("1.500.000")).toBe("1500000");
    expect(toRawNumber("12.50")).toBe("12.50");
    expect(toRawNumber("12.")).toBe("12.");
    expect(toRawNumber(".5")).toBe("0.5");
    expect(toRawNumber("007")).toBe("7");
    expect(toRawNumber("0")).toBe("0");
    expect(toRawNumber("abc")).toBe("");
  });
  it("keeps a minus only when allowed", () => {
    expect(toRawNumber("-1,200")).toBe("1200");
    expect(toRawNumber("-1,200", { negative: true })).toBe("-1200");
  });
  it("groups thousands and leaves decimals alone", () => {
    expect(groupNumber("")).toBe("");
    expect(groupNumber("999")).toBe("999");
    expect(groupNumber("1500000")).toBe("1,500,000");
    expect(groupNumber("1234.5678")).toBe("1,234.5678");
    expect(groupNumber("-1200")).toBe("-1,200");
    expect(groupNumber("12.")).toBe("12.");
  });
  it("round-trips and keeps the caret after the same digits", () => {
    for (const raw of ["0", "1000", "-98765.4", "1500000.05"]) expect(toRawNumber(groupNumber(raw), { negative: true })).toBe(raw);
    expect(caretAfter("1,500,000", 2)).toBe(3); // 1,5|00,000
    expect(caretAfter("1,500", 4)).toBe(5);
    expect(caretAfter("1,500", 0)).toBe(0);
  });
});
