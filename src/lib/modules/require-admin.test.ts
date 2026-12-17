import { describe, it, expect, vi, beforeEach } from "vitest";

const h = vi.hoisted(() => ({ requirePermission: vi.fn(), isSuperAdmin: vi.fn() }));
vi.mock("@/lib/rbac", () => {
  class AuthError extends Error {
    constructor(public code: string, message: string) { super(message); }
  }
  return { requirePermission: h.requirePermission, isSuperAdmin: h.isSuperAdmin, AuthError };
});

import { requireModuleAdmin } from "./require-admin";

describe("requireModuleAdmin (RM-23: only super-admin toggles modules)", () => {
  beforeEach(() => vi.clearAllMocks());

  it("org-admin holding organizations:modules but not super-admin is refused", async () => {
    h.requirePermission.mockResolvedValue({ user: { id: "u-org-admin" } });
    h.isSuperAdmin.mockResolvedValue(false);
    await expect(requireModuleAdmin()).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("a user without the permission is refused before the super-admin check", async () => {
    h.requirePermission.mockRejectedValue(new Error("FORBIDDEN"));
    await expect(requireModuleAdmin()).rejects.toThrow("FORBIDDEN");
    expect(h.isSuperAdmin).not.toHaveBeenCalled();
  });

  it("super-admin passes and gets the session", async () => {
    h.requirePermission.mockResolvedValue({ user: { id: "sa" } });
    h.isSuperAdmin.mockResolvedValue(true);
    await expect(requireModuleAdmin()).resolves.toEqual({ user: { id: "sa" } });
  });
});
