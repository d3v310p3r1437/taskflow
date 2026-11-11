import { describe, it, expect } from "vitest";
import { knownBug } from "@/test-utils/known-bug";
import { hasSuperAdminRole, isPermissionGranted, isAnyPermissionGranted } from "./match";
import { checkRoleAssignable } from "./assign-role";

describe("hasSuperAdminRole", () => {
  it("зөвхөн системийн 'super-admin' дүр", () => {
    expect(hasSuperAdminRole([{ name: "super-admin", isSystem: true }])).toBe(true);
    expect(hasSuperAdminRole([{ name: "org-admin", isSystem: true }, { name: "super-admin", isSystem: true }])).toBe(true);
  });
  it("байгууллагын (is_system=false) 'super-admin' нэртэй дүр super-admin биш", () => {
    expect(hasSuperAdminRole([{ name: "super-admin", isSystem: false }])).toBe(false);
  });
  it("дүргүй/бусад дүр → false", () => {
    expect(hasSuperAdminRole([])).toBe(false);
    expect(hasSuperAdminRole([{ name: "org-admin", isSystem: true }])).toBe(false);
  });
});

describe("isPermissionGranted / isAnyPermissionGranted", () => {
  it("яг таарсан түлхүүр л зөвшөөрнө", () => {
    expect(isPermissionGranted(["tasks:assign", "users:list"], "tasks:assign")).toBe(true);
    expect(isPermissionGranted(["tasks:assign"], "tasks")).toBe(false);
    expect(isPermissionGranted([], "tasks:assign")).toBe(false);
  });
  it("Q-20: ':unit' түлхүүр өргөн түлхүүрийг орлохгүй (тусдаа эрх)", () => {
    expect(isPermissionGranted(["kpi:read:unit"], "kpi:read")).toBe(false);
    expect(isPermissionGranted(["kpi:read"], "kpi:read:unit")).toBe(false);
  });
  it("wildcard '*' requirePermission-д тааруулагддаггүй (super-admin өөр замаар)", () => {
    expect(isPermissionGranted(["*"], "tasks:assign")).toBe(false);
  });
  it("any: ядаж нэг нь таарвал зөвшөөрнө", () => {
    expect(isAnyPermissionGranted(["a"], ["a:unit", "a"])).toBe(true);
    expect(isAnyPermissionGranted(["b"], ["a:unit", "a"])).toBe(false);
    expect(isAnyPermissionGranted(["a"], [])).toBe(false);
  });
});

describe("assignRoleToUser: дүр оноох шалгалт", () => {
  const ORG = "org-1";
  const orgRole = { isSystem: false, organizationId: ORG };

  it("Q-24: өөрийн байгууллагын дүрийг оноож болно", () => {
    expect(checkRoleAssignable({ superAdmin: false, role: orgRole, userOrgId: ORG })).toBeNull();
  });
  it("системийн бус админ системийн дүр оноож болохгүй", () => {
    expect(
      checkRoleAssignable({ superAdmin: false, role: { isSystem: true, organizationId: null }, userOrgId: ORG }),
    ).toBe("Системийн дүр оноох эрх байхгүй.");
  });
  it("super-admin системийн дүр оноож болно", () => {
    expect(
      checkRoleAssignable({ superAdmin: true, role: { isSystem: true, organizationId: null }, userOrgId: ORG }),
    ).toBeNull();
  });
  knownBug("AUTH-003", "Q-24: өөр байгууллагын дүрийг хэрэглэгчид оноохыг татгалзана", () => {
    const foreignRole = { isSystem: false, organizationId: "org-2" };
    expect(checkRoleAssignable({ superAdmin: false, role: foreignRole, userOrgId: ORG })).not.toBeNull();
  });
  knownBug("AUTH-003", "Q-24: super-admin ч гэсэн өөр байгууллагын дүрийг оноож болохгүй", () => {
    const foreignRole = { isSystem: false, organizationId: "org-2" };
    expect(checkRoleAssignable({ superAdmin: true, role: foreignRole, userOrgId: ORG })).not.toBeNull();
  });
});
