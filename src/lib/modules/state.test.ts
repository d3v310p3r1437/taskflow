import { describe, it, expect, vi } from "vitest";
import { enabledFromRows, readModulesFailOpen } from "./state";
import { MODULE_KEYS } from "./registry";

describe("enabledFromRows", () => {
  it("no rows = every module enabled", () => {
    expect(enabledFromRows([]).size).toBe(MODULE_KEYS.length);
  });
  it("disabled rows are removed, others stay", () => {
    const s = enabledFromRows([{ moduleKey: "quiz", isEnabled: false }]);
    expect(s.has("quiz")).toBe(false);
    expect(s.has("feed")).toBe(true);
    expect(s.size).toBe(MODULE_KEYS.length - 1);
  });
  it("is_enabled=true rows and unknown keys change nothing", () => {
    const s = enabledFromRows([{ moduleKey: "quiz", isEnabled: true }, { moduleKey: "bogus", isEnabled: false }]);
    expect(s.size).toBe(MODULE_KEYS.length);
  });
});

describe("readModulesFailOpen", () => {
  it("returns the reader's rows as the enabled set", async () => {
    const s = await readModulesFailOpen("org-1", async () => [{ moduleKey: "chat", isEnabled: false }]);
    expect(s.has("chat")).toBe(false);
    expect(s.size).toBe(MODULE_KEYS.length - 1);
  });
  it("read error (e.g. table missing) = every module enabled + one JSON log line", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      const s = await readModulesFailOpen("org-1", async () => {
        throw new Error('relation "organization_modules" does not exist');
      });
      expect(s.size).toBe(MODULE_KEYS.length);
      expect(spy).toHaveBeenCalledTimes(1);
      const line = JSON.parse(spy.mock.calls[0][0] as string);
      expect(line).toMatchObject({ level: "error", event: "modules.read_failed", orgId: "org-1" });
    } finally {
      spy.mockRestore();
    }
  });
});
