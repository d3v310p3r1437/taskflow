import { MODULE_BY_KEY, softRequirementWarnings, type ModuleGroup, type ModuleKey } from "./registry";

/** Pure UI helpers for the module lists (RM-23 settings pages). */
export const MODULE_GROUP_ORDER: readonly ModuleGroup[] = ["communication", "hr", "performance", "learning", "rewards"];

export const MODULE_GROUP_LABELS: Record<ModuleGroup, string> = {
  communication: "Харилцаа, мэдээлэл",
  hr: "Хүний нөөц",
  performance: "Гүйцэтгэл, төлөвлөлт",
  learning: "Сургалт, тоглоом",
  rewards: "Урамшуулал",
};

/** Module → «works better with X» sentences, for the modules that are on and miss a soft dependency. */
export function moduleWarnings(enabled: ReadonlySet<ModuleKey>): Map<ModuleKey, string> {
  const out = new Map<ModuleKey, string>();
  for (const w of softRequirementWarnings(enabled)) {
    const names = w.missing.map((k) => `«${MODULE_BY_KEY.get(k)?.label ?? k}»`).join(", ");
    out.set(w.module, `${names} унтраалттай тул энэ модулийн зарим хэсэг (оноо, үзүүлэлт) бүрэн тооцогдохгүй.`);
  }
  return out;
}
