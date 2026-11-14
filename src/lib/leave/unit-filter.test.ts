import { describe, expect, it } from "vitest";
import { yearlyStatsUnitFilter } from "./unit-filter";

describe("yearlyStatsUnitFilter (LEAVE-008)", () => {
  it("full reader without a selection: no filter", () => {
    expect(yearlyStatsUnitFilter(undefined, null)).toBeNull();
  });

  it("full reader with a selection: that unit only", () => {
    expect([...yearlyStatsUnitFilter("u1", null)!]).toEqual(["u1"]);
  });

  it("scoped reader without a selection: whole scope", () => {
    expect([...yearlyStatsUnitFilter(undefined, ["u1", "u2"])!].sort()).toEqual(["u1", "u2"]);
  });

  it("scoped reader selecting a unit inside the scope", () => {
    expect([...yearlyStatsUnitFilter("u2", ["u1", "u2"])!]).toEqual(["u2"]);
  });

  it("scoped reader selecting a unit outside the scope: nothing", () => {
    expect(yearlyStatsUnitFilter("x", ["u1"])!.size).toBe(0);
  });

  it("scoped reader with no assigned unit: nothing", () => {
    expect(yearlyStatsUnitFilter(undefined, [])!.size).toBe(0);
  });
});
