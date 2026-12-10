import { describe, expect, it } from "vitest";
import { evaluateTargetSchema } from "./meetings";
import { m } from "./messages";

describe("evaluateTargetSchema (RM-18)", () => {
  it("rejects an empty score instead of coercing it to 0", () => {
    const r = evaluateTargetSchema.safeParse({ score: "", note: "" });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(m.required);
  });
  it("accepts 0 and 100 (string or number) and rejects out of range", () => {
    expect(evaluateTargetSchema.parse({ score: "0" }).score).toBe(0);
    expect(evaluateTargetSchema.parse({ score: 100 }).score).toBe(100);
    expect(evaluateTargetSchema.safeParse({ score: "101" }).success).toBe(false);
  });
});
