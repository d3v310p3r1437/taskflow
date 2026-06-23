export type ScoredTarget = { score: number | null };

/** Per-assignment combined score: average of all targets (null score treated as 0). Returns null for empty list. */
export function calcAssignmentScore(targets: ScoredTarget[]): number | null {
  if (targets.length === 0) return null;
  const sum = targets.reduce((acc, t) => acc + (t.score ?? 0), 0);
  return Math.round(sum / targets.length);
}
