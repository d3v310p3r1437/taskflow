import { describe, expect, it } from "vitest";
import { PERMISSIONS } from "./catalog";
import { applyScope, groupPermissions, requiredKeys, scopeOf, type PermissionRef } from "./permission-groups";

const refs: PermissionRef[] = PERMISSIONS.map((p, i) => ({ id: String(i), key: p.key, description: p.description }));
const groups = groupPermissions(refs);
const rowsFlat = groups.flatMap((g) => g.rows);
const available = new Set(refs.map((r) => r.key));

describe("groupPermissions", () => {
  it("every permission appears exactly once", () => {
    const keys = rowsFlat.flatMap((r) => (r.kind === "single" ? [r.perm.key] : [r.org?.key, r.unit.key].filter(Boolean)));
    expect(keys.sort()).toEqual([...available].sort());
  });

  it("pairs x with x:unit into one scoped row", () => {
    const hr = rowsFlat.find((r) => r.kind === "scoped" && r.unit.key === "hr:read:unit");
    expect(hr).toMatchObject({ kind: "scoped", org: { key: "hr:read" } });
  });

  it("groups use the catalog module labels, in catalog order", () => {
    expect(groups[0].label).toBe("Байгууллага");
    expect(groups.filter((g) => g.label === "Бусад").map((g) => g.module)).toEqual([]);
  });
});

describe("requiredKeys («засах ⇒ харах»)", () => {
  it("adds implied and :list keys transitively, never the key itself", () => {
    const forced = requiredKeys(new Set(["units:update"]), available);
    expect(forced.has("units:list")).toBe(true);
    expect(forced.has("units:update")).toBe(false);
  });
  it("a required key stays locked even when also picked by hand", () => {
    expect(requiredKeys(new Set(["units:update", "units:list"]), available).has("units:list")).toBe(true);
  });
  it("nothing selected → nothing forced", () => {
    expect(requiredKeys(new Set(), available).size).toBe(0);
  });
});

describe("scope choice", () => {
  const row = rowsFlat.find((r) => r.kind === "scoped" && r.unit.key === "hr:read:unit");
  if (!row || row.kind !== "scoped") throw new Error("fixture");
  it("org and unit are mutually exclusive", () => {
    let sel = applyScope(row, "unit", new Set(["hr:read"]));
    expect(scopeOf(row, sel)).toBe("unit");
    expect(sel.has("hr:read")).toBe(false);
    sel = applyScope(row, "org", sel);
    expect(scopeOf(row, sel)).toBe("org");
    expect(sel.has("hr:read:unit")).toBe(false);
    expect(scopeOf(row, applyScope(row, "none", sel))).toBe("none");
  });
});
