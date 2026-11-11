import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { calcDayHours } from "./day-hours";
import { calcNightHours } from "@/lib/utils/night-hours";

describe("шөнийн/өдрийн цаг (Q-54)", () => {
  it("Q-54: 22:00-06:00 = 8 шөнийн цаг", () => {
    expect(calcNightHours("22:00", "06:00")).toBe(8);
  });
  it("Q-54: end==start = 24 цагийн ээлж, 8 шөнийн цаг", () => {
    expect(calcNightHours("08:00", "08:00")).toBe(8);
  });
  it("Q-54: өдрийн ээлж шөнийн цаггүй", () => {
    expect(calcNightHours("09:00", "18:00")).toBe(0);
  });
  it("Q-54: өдрийн цаг = нийт - шөнө", () => {
    expect(calcDayHours(20, 8)).toBe(12);
  });
  knownBug("SCHED-005", "Q-54: 'өдрийн цаг' сөрөг болохгүй", () => {
    expect(calcDayHours(6, 8)).toBeGreaterThanOrEqual(0);
  });
});
