import { describe, it, expect, vi } from "vitest";
vi.mock("@/db", () => ({ db: {} }));
import { audienceWithinScope } from "./audience";

describe("D-29 announcement:manage:unit хүрээ", () => {
  const units = new Set(["u1", "u2"]);
  const people = new Set(["p1"]);
  it("«Бүх ажилтан» хэзээ ч хүрээнд багтахгүй", () => {
    expect(audienceWithinScope("all", { unitIds: [], userIds: [], includeSubunits: false }, units, people)).toBe(false);
  });
  it("бүх нэгж хүрээнийх байх ёстой (дэд нэгжийг оруулсан ч)", () => {
    expect(audienceWithinScope("units", { unitIds: ["u1", "u2"], userIds: [], includeSubunits: true }, units, people)).toBe(true);
    expect(audienceWithinScope("units", { unitIds: ["u1", "x"], userIds: [], includeSubunits: false }, units, people)).toBe(false);
    expect(audienceWithinScope("units", { unitIds: [], userIds: [], includeSubunits: false }, units, people)).toBe(false);
  });
  it("хүмүүс хүрээний нэгжид томилгоотой байх ёстой", () => {
    expect(audienceWithinScope("users", { unitIds: [], userIds: ["p1"], includeSubunits: false }, units, people)).toBe(true);
    expect(audienceWithinScope("users", { unitIds: [], userIds: ["p1", "p9"], includeSubunits: false }, units, people)).toBe(false);
  });
});
