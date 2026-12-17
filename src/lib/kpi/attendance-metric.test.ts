import { describe, it, expect, vi, beforeEach } from "vitest";

const enabled = vi.fn();
const load = vi.fn();
vi.mock("@/lib/modules/state", () => ({ isModuleEnabled: (...a: unknown[]) => enabled(...a) }));
vi.mock("@/lib/attendance/load", () => ({ loadAttendance: (...a: unknown[]) => load(...a) }));
vi.mock("@/db", () => ({
  db: {
    select: () => ({
      from: () => ({ leftJoin: () => ({ where: () => Object.assign(Promise.resolve([{ workDayCount: 21, totalWorkHours: 168 }]), { groupBy: () => Promise.resolve([{ employeeId: "e1", workDayCount: 21, totalWorkHours: 168 }]) }) }) }),
    }),
  },
}));

import { computeAutoMetric, buildUsersMetricResolver } from "./metrics";

const day = (status: string) => ({ status }) as never;
const ctx = { orgId: "o", userId: "u1", employeeId: "e1", periodStart: "2031-03-01", periodEnd: "2031-03-31" };

beforeEach(() => { enabled.mockReset(); load.mockReset(); });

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
});
