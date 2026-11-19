// Q-37 (ХТХ 56.1): undsen/geree/turshilt = own-establishment main job; hunii_oron_tur = a NEW hire
// into an absent person's post — that is their main (only) appointment, so it is primary too.
// Secondary subtypes coexist with a primary appointment (don't displace it).
export const SECONDARY_SUBTYPES = ["havsran", "tur_orlon"] as const;
export const PRIMARY_SUBTYPES = ["undsen", "geree", "turshilt", "hunii_oron_tur"] as const;

export function isPrimarySubtype(subtype: string | null | undefined): boolean {
  return !subtype || !(SECONDARY_SUBTYPES as readonly string[]).includes(subtype);
}

/** Subtypes that stand in for another person (covers_user_id is meaningful) — Q-37/Q-38. */
export const COVER_SUBTYPES = ["tur_orlon", "hunii_oron_tur", "havsran"] as const;

/** Q-38: how a substitute's arrangement reads in "Орлогч: … (…)". */
export const SUBSTITUTE_KIND_LABELS: Record<string, string> = {
  tur_orlon:      "түр орлон",
  havsran:        "хавсран",
  hunii_oron_tur: "хүний оронд түр",
};

/**
 * U-13 / Q-37: the label under the person who covers someone. Only tur_orlon reads
 * "…-ийн оронд", hunii_oron_tur "…-ийн оронд (түр)"; havsran is its own label. Other subtypes: none.
 */
export function coverLabel(subtype: string | null | undefined, coveredName: string | null | undefined): string | null {
  const name = coveredName?.trim();
  if (!name) return null;
  switch (subtype) {
    case "tur_orlon":      return `${name}-ийн оронд`;
    case "hunii_oron_tur": return `${name}-ийн оронд (түр)`;
    case "havsran":        return `${name}-ийн ажлыг хавсран`;
    default:               return null;
  }
}

/** Q-38: "Орлогч: Б.Бат (түр орлон)" on an absent person's row. */
export function substituteLabel(subtype: string | null | undefined, substituteName: string | null | undefined): string | null {
  const name = substituteName?.trim();
  if (!name) return null;
  const kind = subtype ? SUBSTITUTE_KIND_LABELS[subtype] : undefined;
  return kind ? `Орлогч: ${name} (${kind})` : `Орлогч: ${name}`;
}

/** SQL IN-list literal of the primary subtypes, for raw SQL fragments (server only). */
export const PRIMARY_SUBTYPES_SQL_LIST = PRIMARY_SUBTYPES.map((s) => `'${s}'`).join(",");
