import { describe, it, expect } from "vitest";
import { enabledFromRows } from "./state";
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
