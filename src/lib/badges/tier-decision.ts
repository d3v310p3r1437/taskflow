/** Цолны tier шийдвэр — цэвэр функц (compute.ts-аас гаргасан, ажиллагаа хэвээр). */

export type TierRow = { tierLevel: number; threshold: number };

/** BADGE-001: a tier threshold below 1 would award every employee (count metrics default to 0). */
export const BADGE_MIN_THRESHOLD = 1;

/** Тухайн утганд тохирох хамгийн өндөр tier (тохирохгүй бол 0). tiers нь level өсөхөөр. */
export function resolveTier(tiers: TierRow[], value: number): number {
  let earned = 0;
  for (const t of tiers) {
    // BADGE-001: a misconfigured (<1) threshold never awards automatically
    if (t.threshold >= BADGE_MIN_THRESHOLD && value >= t.threshold) earned = t.tierLevel;
  }
  return earned;
}

/** BADGE-001: thresholds ≥1 and strictly increasing with the tier level. */
export function checkTierThresholds(tiers: { tierLevel: number; threshold: number }[]): string | null {
  const sorted = [...tiers].sort((a, b) => a.tierLevel - b.tierLevel);
  for (let i = 0; i < sorted.length; i++) {
    if (!(sorted[i].threshold >= BADGE_MIN_THRESHOLD)) return `Босго ${BADGE_MIN_THRESHOLD}-ээс багагүй байна.`;
    if (i > 0 && sorted[i].threshold <= sorted[i - 1].threshold) {
      return "Дараагийн түвшний босго өмнөхөөсөө их байх ёстой.";
    }
  }
  return null;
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
