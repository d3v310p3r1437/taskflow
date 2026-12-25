import { describe, expect, it } from "vitest";
import { claimOverdueReminder } from "./tasks-overdue-seen";

const memory = () => {
  const m = new Map<string, string>();
  return () => ({ getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) });
};

describe("overdue reminder", () => {
  it("once a day per person; the day changes at midnight in Ulaanbaatar", () => {
    const s = memory();
    const at = (iso: string, who = "a") => claimOverdueReminder(s, who, new Date(iso));
    expect(at("2026-12-25T02:00:00Z")).toBe(true);
    expect(at("2026-12-25T15:59:00Z")).toBe(false); // 23:59 in Ulaanbaatar
    expect(at("2026-12-25T15:59:00Z", "b")).toBe(true); // another person on the same computer
    expect(at("2026-12-25T16:01:00Z")).toBe(true); // the next day there
  });

  it("blocked storage does not throw", () => {
    expect(claimOverdueReminder(() => { throw new Error("denied"); }, "a")).toBeNull();
  });
});
