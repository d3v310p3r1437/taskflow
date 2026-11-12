import { describe, it, expect, vi, beforeEach } from "vitest";
import { orgUnits } from "@/db/schema";

// rows the mocked query returns = ids that exist AND belong to the org
let rowsInOrg: { id: string }[] = [];
const where = vi.fn(async () => rowsInOrg);
const from = vi.fn(() => ({ where }));
const select = vi.fn(() => ({ from }));

vi.mock("@/db", () => ({ db: { select: () => select() } }));
vi.mock("@/lib/rbac", () => ({
  AuthError: class AuthError extends Error {
    constructor(public code: string, message: string) { super(message); this.name = "AuthError"; }
  },
}));

import { normalizeIds, allInOrg, assertSameOrg, CROSS_ORG_MESSAGE } from "./same-org";

beforeEach(() => {
  rowsInOrg = [];
  select.mockClear();
  where.mockClear();
});

describe("normalizeIds", () => {
  it("null/undefined/хоосон мөрийг алгасаж, давхардлыг арилгана", () => {
    expect(normalizeIds(null)).toEqual([]);
    expect(normalizeIds(undefined)).toEqual([]);
    expect(normalizeIds("")).toEqual([]);
    expect(normalizeIds("a")).toEqual(["a"]);
    expect(normalizeIds(["a", null, "b", "a", undefined, ""])).toEqual(["a", "b"]);
  });
});

describe("allInOrg / assertSameOrg (3.3 cross-tenant FK)", () => {
  it("тохируулаагүй optional FK (null) → DB асуухгүй, зөвшөөрнө", async () => {
    expect(await allInOrg(orgUnits, null, "org-a")).toBe(true);
    expect(select).not.toHaveBeenCalled();
  });

  it("бүх id өөрийн байгууллагад байвал true", async () => {
    rowsInOrg = [{ id: "u1" }, { id: "u2" }];
    expect(await allInOrg(orgUnits, ["u1", "u2", "u1"], "org-a")).toBe(true);
  });

  it("ORG-003 / HR-006 / SCHED-007: өөр байгууллагын (эсвэл байхгүй) id байвал false", async () => {
    rowsInOrg = [{ id: "u1" }];
    expect(await allInOrg(orgUnits, ["u1", "other-org-unit"], "org-a")).toBe(false);
  });

  it("assertSameOrg нь FORBIDDEN AuthError-ийг Монгол мессежээр шиднэ", async () => {
    rowsInOrg = [];
    await expect(assertSameOrg(orgUnits, "other-org-unit", "org-a")).rejects.toMatchObject({
      name: "AuthError",
      code: "FORBIDDEN",
      message: CROSS_ORG_MESSAGE,
    });
    rowsInOrg = [{ id: "u1" }];
    await expect(assertSameOrg(orgUnits, "u1", "org-a")).resolves.toBeUndefined();
  });
});
