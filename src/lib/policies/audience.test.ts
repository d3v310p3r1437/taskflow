import { describe, expect, it } from "vitest";
import { appliesSince, unitChain, type PersonFact, type TargetFact } from "./audience";

const parents = new Map<string, string | null>([["root", null], ["dep", "root"], ["team", "dep"], ["x", "y"], ["y", "x"]]);
const target = (o: Partial<TargetFact>): TargetFact => ({ targetType: "unit", orgUnitId: null, positionId: null, includeSubunits: false, createdOn: "2026-02-01", ...o });
const person = (unitId: string, positionId: string | null = null, since = "2026-03-01"): PersonFact => ({ createdOn: "2026-01-01", assignments: [{ unitId, positionId, since }] });

describe("appliesSince", () => {
  it("unit targets reach sub-units only when asked", () => {
    expect(appliesSince([target({ orgUnitId: "dep" })], person("dep"), parents)).toBe("2026-03-01");
    expect(appliesSince([target({ orgUnitId: "dep" })], person("team"), parents)).toBeNull();
    expect(appliesSince([target({ orgUnitId: "dep", includeSubunits: true })], person("team"), parents)).toBe("2026-03-01");
    expect(appliesSince([target({ orgUnitId: "team", includeSubunits: true })], person("dep"), parents)).toBeNull();
  });
  it("positions and everyone; the earliest matching target counts", () => {
    expect(appliesSince([target({ targetType: "position", positionId: "driver" })], person("x", "driver"), parents)).toBe("2026-03-01");
    expect(appliesSince([target({ targetType: "position", positionId: "driver" })], person("x"), parents)).toBeNull();
    expect(appliesSince([target({ targetType: "all" })], { createdOn: "2026-05-05", assignments: [] }, parents)).toBe("2026-05-05");
    expect(appliesSince([target({ orgUnitId: "dep" }), target({ targetType: "all" })], person("dep"), parents)).toBe("2026-02-01");
    expect(appliesSince([], person("dep"), parents)).toBeNull();
  });
  it("a cyclic unit tree does not hang", () => {
    expect([...unitChain("x", parents)].sort()).toEqual(["x", "y"]);
  });
});
