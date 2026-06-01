export type CriteriaWeight = { key: string; weight: number };
export type GradeScaleEntry = {
  grade: string;
  minScore: number;
  maxScore: number;
  label?: string | null;
};

/**
 * Weighted composite of non-null sources only.
 * Weights are normalized over the available (non-null) sources so a missing
 * source doesn't penalize the score — it's simply excluded from the calc.
 * Both null → null.
 */
export function computeCompositeScore(
  planFulfillmentPct: number | null,
  directorTaskPct: number | null,
  criteria: CriteriaWeight[]
): number | null {
  const planWeight = criteria.find((c) => c.key === "plan_fulfillment")?.weight ?? 0;
  const taskWeight = criteria.find((c) => c.key === "director_tasks")?.weight ?? 0;

  const sources: { pct: number; weight: number }[] = [];
  if (planFulfillmentPct !== null) sources.push({ pct: planFulfillmentPct, weight: planWeight });
  if (directorTaskPct !== null) sources.push({ pct: directorTaskPct, weight: taskWeight });

  if (sources.length === 0) return null;

  const totalWeight = sources.reduce((s, src) => s + src.weight, 0);
  if (totalWeight === 0) return null;

  const score = sources.reduce((s, src) => s + src.pct * src.weight, 0) / totalWeight;
  return Math.round(score * 100) / 100;
}

/** Maps a numeric score (0–100) to a grade using the org's grade scale. */
export function scoreToGrade(
  score: number | null,
  gradeScale: GradeScaleEntry[]
): { grade: string; label: string | null } | null {
  if (score === null || gradeScale.length === 0) return null;
  for (const g of gradeScale) {
    if (score >= g.minScore && score <= g.maxScore) {
      return { grade: g.grade, label: g.label ?? null };
    }
  }
  const sorted = [...gradeScale].sort((a, b) => a.minScore - b.minScore);
  const lowest = sorted[0];
  if (lowest && score < lowest.minScore) {
    return { grade: lowest.grade, label: lowest.label ?? null };
  }
  return null;
}
