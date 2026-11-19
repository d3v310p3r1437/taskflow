import { describe, it, expect } from "vitest";
import { calcDayHours } from "./day-hours";
import { calcNightHours } from "@/lib/utils/night-hours";
import { nextScheduleStatus, canEditScheduleCell, changeNeedsNotice, longShiftWarning } from "./rules";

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
  it("SCHED-005 · Q-54: 'өдрийн цаг' сөрөг болохгүй", () => {
    expect(calcDayHours(6, 8)).toBeGreaterThanOrEqual(0);
  });
  it("SCHED-005 · Q-54: 12 цагаас урт ээлжид хуулийн анхааруулга", () => {
    expect(longShiftWarning(24)).toMatch(/ХТХ 90/);
    expect(longShiftWarning(12)).toBeNull();
    expect(longShiftWarning(8)).toBeNull();
  });
});

describe("сарын хуваарийн төлөв (Q-53, D-29)", () => {
  it("ноорог → батлагдсан → түгжигдсэн, алгасахгүй", () => {
    expect(nextScheduleStatus("draft", "approve")).toBe("approved");
    expect(nextScheduleStatus("approved", "lock")).toBe("locked");
    expect(nextScheduleStatus("draft", "lock")).toBeNull();
    expect(nextScheduleStatus("locked", "approve")).toBeNull();
  });
  it("түгжигдсэн сарыг зөвхөн байгууллагын schedule:manage засна", () => {
    expect(canEditScheduleCell("locked", false)).toBe(false);
    expect(canEditScheduleCell("locked", true)).toBe(true);
    expect(canEditScheduleCell("approved", false)).toBe(true);
  });
  it("батлагдсаны дараах өөрчлөлтөд мэдэгдэл", () => {
    expect(changeNeedsNotice("draft")).toBe(false);
    expect(changeNeedsNotice("approved")).toBe(true);
    expect(changeNeedsNotice("locked")).toBe(true);
  });
});
