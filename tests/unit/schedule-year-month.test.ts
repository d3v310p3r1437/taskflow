import { describe, expect, it } from "vitest";
import { yearMonthSchema } from "@/lib/validators/monthly-schedule";

describe("SCHED-006 yearMonthSchema", () => {
  it("accepts real months and coerces strings", () => {
    expect(yearMonthSchema.parse({ year: "2026", month: "11" })).toEqual({ year: 2026, month: 11 });
  });
  it.each([[2026, 0], [2026, 13], [99999, 1], [1999, 5], [2026, 1.5]])("rejects %s-%s", (year, month) => {
    expect(yearMonthSchema.safeParse({ year, month }).success).toBe(false);
  });
});
