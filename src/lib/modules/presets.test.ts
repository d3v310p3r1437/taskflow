import { describe, expect, it } from "vitest";
import { MODULE_KEYS, softRequirementWarnings, type ModuleKey } from "./registry";
import { MODULE_PRESETS, disabledModulesOf, presetLabelFor } from "./presets";
import { orgDisabledModulesSchema } from "@/lib/validators/organization-modules";

const preset = (key: string) => MODULE_PRESETS.find((p) => p.key === key)!;

describe("module presets", () => {
  it("full = every module, so nothing is switched off", () => {
    expect(disabledModulesOf(preset("full").modules)).toEqual([]);
  });

  it("government has 18 modules, small company 8, no duplicates", () => {
    for (const [key, size] of [["government", 18], ["small", 8]] as const) {
      expect(new Set(preset(key).modules).size, key).toBe(size);
      expect(preset(key).modules, key).toHaveLength(size);
      expect(disabledModulesOf(preset(key).modules), key).toHaveLength(MODULE_KEYS.length - size);
    }
    expect(disabledModulesOf(preset("government").modules).sort()).toEqual(
      ["badges", "crossword", "kpi", "okr", "org-values", "review360", "wordsearch"],
    );
  });

  it("no preset leaves an enabled module without what it works better with", () => {
    for (const p of MODULE_PRESETS) expect(softRequirementWarnings(new Set<ModuleKey>(p.modules)), p.key).toEqual([]);
  });

  it("names the preset from the switched-off set, in any order; anything else is custom", () => {
    expect(presetLabelFor([])).toBe("Бүрэн");
    expect(presetLabelFor(disabledModulesOf(preset("government").modules).reverse())).toBe("Төрийн байгууллага");
    expect(presetLabelFor(["chat"])).toBe("Өөрөө сонгосон");
  });
});

describe("orgDisabledModulesSchema", () => {
  it("accepts known keys and drops duplicates", () => {
    expect(orgDisabledModulesSchema.parse(["chat", "okr", "chat"])).toEqual(["chat", "okr"]);
    expect(orgDisabledModulesSchema.parse([])).toEqual([]);
  });
  it("rejects an unknown key with a Mongolian message", () => {
    const r = orgDisabledModulesSchema.safeParse(["users"]);
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0]?.message).toBe("Зөв модуль сонгоно уу.");
  });
});
