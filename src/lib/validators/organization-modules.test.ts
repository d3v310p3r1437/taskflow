import { describe, expect, it } from "vitest";
import { setModuleSchema } from "./organization-modules";

const ORG = "3f1c6d7e-8a4b-4c5d-9e2f-1a2b3c4d5e6f";

describe("setModuleSchema", () => {
  it("accepts a valid input", () => {
    const r = setModuleSchema.safeParse({ organizationId: ORG, moduleKey: "chat", enabled: false });
    expect(r.success).toBe(true);
    if (r.success) expect(r.data.enabled).toBe(false);
  });

  it("enabled must be a real boolean (no coerce): \"false\" string and missing are rejected", () => {
    const base = { organizationId: ORG, moduleKey: "chat" };
    expect(setModuleSchema.safeParse({ ...base, enabled: "false" }).success).toBe(false);
    expect(setModuleSchema.safeParse({ ...base }).success).toBe(false);
    expect(setModuleSchema.safeParse({ ...base, enabled: true }).success).toBe(true);
    expect(setModuleSchema.safeParse({ ...base, enabled: false }).success).toBe(true);
  });

  it("rejects an unknown module key with a Mongolian message", () => {
    const r = setModuleSchema.safeParse({ organizationId: ORG, moduleKey: "nope", enabled: true });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("Зөв модуль сонгоно уу.");
  });

  it("rejects a non-uuid organization id with a Mongolian message", () => {
    const r = setModuleSchema.safeParse({ organizationId: "x", moduleKey: "chat", enabled: true });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("Зөв ID оруулна уу.");
  });
});
