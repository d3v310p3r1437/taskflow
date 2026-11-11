/** Цолны tier шийдвэр — цэвэр функц (compute.ts-аас гаргасан, ажиллагаа хэвээр). */

export type TierRow = { tierLevel: number; threshold: number };

/** Тухайн утганд тохирох хамгийн өндөр tier (тохирохгүй бол 0). tiers нь level өсөхөөр. */
export function resolveTier(tiers: TierRow[], value: number): number {
  let earned = 0;
  for (const t of tiers) {
    if (value >= t.threshold) earned = t.tierLevel;
  }
  return earned;
}

export type BadgeDecision =
  | { kind: "skip" }
  | { kind: "new"; tier: number; historyFrom: number; historyTo: number }
  | { kind: "update"; finalTier: number; changed: boolean; historyFrom: number | null; historyTo: number | null };

/** value=null → skip (fail-safe). existing байхгүй ба tier 0 → skip. tier БУУРАХГҮЙ. */
export function decideBadge(
  tiers: TierRow[],
  value: number | null,
  existing: { tierLevel: number; currentValue: number } | undefined,
): BadgeDecision {
  if (value == null) return { kind: "skip" };
  const newTier = resolveTier(tiers, value);
  if (!existing) {
    if (newTier === 0) return { kind: "skip" };
    return { kind: "new", tier: newTier, historyFrom: 0, historyTo: newTier };
  }
  const finalTier = Math.max(existing.tierLevel, newTier);
  const changed = finalTier !== existing.tierLevel || value !== existing.currentValue;
  const up = newTier > existing.tierLevel;
  return {
    kind: "update",
    finalTier,
    changed,
    historyFrom: up ? existing.tierLevel : null,
    historyTo: up ? newTier : null,
  };
}
