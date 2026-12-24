import { MODULE_KEYS, type ModuleKey } from "./registry";

/**
 * Starting module sets offered when a super-admin creates an organization. Only a starting point:
 * nothing links the organization to its preset afterwards (/organizations/[id]/modules changes it).
 */
export type ModulePreset = { key: "full" | "government" | "small"; label: string; modules: readonly ModuleKey[] };

export const MODULE_PRESETS: readonly ModulePreset[] = [
  { key: "full", label: "Бүрэн", modules: MODULE_KEYS },
  {
    key: "government",
    label: "Төрийн байгууллага",
    modules: [
      "feed", "announcements", "chat", "letters", "requests", "petitions", "files", "policies",
      "leave", "work-schedule", "attendance", "trips", "briefings", "safety",
      "tasks", "plans", "meetings", "evaluations",
      "quiz", "surveys",
    ],
  },
  {
    key: "small",
    label: "Жижиг компани",
    modules: ["feed", "announcements", "chat", "files", "leave", "work-schedule", "attendance", "tasks"],
  },
];

export const CUSTOM_PRESET_LABEL = "Өөрөө сонгосон";

export function disabledModulesOf(enabled: readonly ModuleKey[]): ModuleKey[] {
  return MODULE_KEYS.filter((k) => !enabled.includes(k));
}

/** The preset that switches off exactly these modules, if any. */
export function presetFor(disabled: readonly ModuleKey[]): ModulePreset | undefined {
  const off = new Set(disabled);
  return MODULE_PRESETS.find((p) => {
    const presetOff = disabledModulesOf(p.modules);
    return presetOff.length === off.size && presetOff.every((k) => off.has(k));
  });
}

export function presetLabelFor(disabled: readonly ModuleKey[]): string {
  return presetFor(disabled)?.label ?? CUSTOM_PRESET_LABEL;
}
