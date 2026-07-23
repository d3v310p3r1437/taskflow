/**
 * Client-safe цолны ахиц/од тооцоо (NO db import).
 *
 * Ажилтны одоогийн tier-ээс дараагийнх хүртэлх ахиц + 5 одны дүрслэл.
 * Leaderboard БИШ — зөвхөн өөрийн дэвшил.
 */

export type ProgressTier = { tierLevel: number; threshold: number };

export type BadgeProgress = {
  isMaxTier:    boolean;
  progressPct:  number;      // 0–100 (дараагийн шат хүртэл)
  stars:        number;      // 0–5 (дүрслэл)
  nextThreshold: number | null;
  remaining:    number | null; // дараагийн босго хүртэл үлдэгдэл
};

/**
 * tiers — level өсөхөөр эрэмбэлэгдсэн байх ёстой. earnedTier нь авсан tier (1..N).
 * currentValue нь хамгийн сүүлд тооцсон метрик утга.
 */
export function computeBadgeProgress(
  tiers: ProgressTier[],
  earnedTier: number,
  currentValue: number,
): BadgeProgress {
  const maxLevel = tiers.length > 0 ? Math.max(...tiers.map((t) => t.tierLevel)) : earnedTier;

  // Дээд tier — дүүрэн
  if (earnedTier >= maxLevel) {
    return { isMaxTier: true, progressPct: 100, stars: 5, nextThreshold: null, remaining: null };
  }

  const current = tiers.find((t) => t.tierLevel === earnedTier);
  const next    = tiers.find((t) => t.tierLevel === earnedTier + 1);

  // Хамгаалалт: дараагийн tier тодорхойгүй бол дүүрэн гэж үзнэ
  if (!next) {
    return { isMaxTier: true, progressPct: 100, stars: 5, nextThreshold: null, remaining: null };
  }

  const base = current?.threshold ?? 0;
  const span = next.threshold - base;
  const raw  = span > 0 ? (currentValue - base) / span : 0;
  const pct  = Math.max(0, Math.min(1, raw));

  return {
    isMaxTier:     false,
    progressPct:   Math.round(pct * 100),
    stars:         Math.max(0, Math.min(5, Math.round(pct * 5))),
    nextThreshold: next.threshold,
    remaining:     Math.max(0, next.threshold - currentValue),
  };
}
