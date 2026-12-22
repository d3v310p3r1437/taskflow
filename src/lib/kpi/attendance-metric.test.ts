import { describe, it, expect, vi, beforeEach } from "vitest";

const enabled = vi.fn();
const load = vi.fn();
let firstPunch: Date | null = new Date("2031-01-01T00:00:00Z");
vi.mock("@/lib/modules/state", () => ({ isModuleEnabled: (...a: unknown[]) => enabled(...a) }));
vi.mock("@/lib/attendance/load", () => ({ loadAttendance: (...a: unknown[]) => load(...a) }));
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({ where: () => Promise.resolve([{ first: firstPunch }]), leftJoin: () => ({ where: () => Object.assign(Promise.resolve([{ workDayCount: 21, totalWorkHours: 168 }]), { groupBy: () => Promise.resolve([{ employeeId: "e1", workDayCount: 21, totalWorkHours: 168 }]) }) }) }),
    }),
  },
}));

import { computeAutoMetric, buildUsersMetricResolver } from "./metrics";

const day = (status: string) => ({ status }) as never;
const ctx = { orgId: "o", userId: "u1", employeeId: "e1", periodStart: "2031-03-01", periodEnd: "2031-03-31" };

beforeEach(() => { enabled.mockReset(); load.mockReset(); firstPunch = new Date("2031-01-01T00:00:00Z"); });

describe("KPI attendance metric", () => {
  it("attendance metric uses real days when module enabled", async () => {
    enabled.mockResolvedValue(true);
    load.mockResolvedValue(new Map([["u1", [day("present"), day("late"), day("early_leave"), day("late_early"), day("incomplete"), day("absent"), day("leave"), day("holiday"), day("day_off"), day("pending")]]]));
    expect(await computeAutoMetric("attendance", ctx)).toBe(5);
    // works without a profile too (default hours)
    expect(await computeAutoMetric("attendance", { ...ctx, employeeId: null })).toBe(5);
    const r = await buildUsersMetricResolver(
      { orgId: "o", userIds: ["u1", "u2"], employeeIdByUser: new Map(), periodStart: "2031-03-01", periodEnd: "2031-03-31" },
      new Set(["attendance"]),
    );
    expect(r("u1", "attendance")).toBe(5);
    expect(r("u2", "attendance")).toBe(0);
  });

  it("falls back to scheduled work days when disabled", async () => {
    enabled.mockResolvedValue(false);
    expect(await computeAutoMetric("attendance", ctx)).toBe(21);
    expect(await computeAutoMetric("attendance", { ...ctx, employeeId: null })).toBeNull();
    expect(load).not.toHaveBeenCalled();
    const r = await buildUsersMetricResolver(
      { orgId: "o", userIds: ["u1"], employeeIdByUser: new Map([["u1", "e1"]]), periodStart: "2031-03-01", periodEnd: "2031-03-31" },
      new Set(["attendance"]),
    );
    expect(r("u1", "attendance")).toBe(21);
  });

  it("R11: period before the org's first punch falls back to the schedule count", async () => {
    enabled.mockResolvedValue(true);
    firstPunch = new Date("2031-03-10T01:00:00+08:00");
    expect(await computeAutoMetric("attendance", ctx)).toBe(21); // 2031-03-01 < 2031-03-10
    expect(load).not.toHaveBeenCalled();
    firstPunch = new Date("2031-03-01T00:30:00+08:00");
    load.mockResolvedValue(new Map([["u1", [day("present")]]]));
    expect(await computeAutoMetric("attendance", ctx)).toBe(1); // starts on the first-punch date
  });

  it("R11: org without punches uses the schedule count", async () => {
    enabled.mockResolvedValue(true);
    firstPunch = null;
    expect(await computeAutoMetric("attendance", ctx)).toBe(21);
    expect(load).not.toHaveBeenCalled();
  });

  it("loader RangeError falls back to the schedule count instead of throwing", async () => {
    enabled.mockResolvedValue(true);
    load.mockRejectedValue(new RangeError("range too long"));
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await computeAutoMetric("attendance", { ...ctx, periodEnd: "2033-01-01" })).toBe(21);
  });
});
