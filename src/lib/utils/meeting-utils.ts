/**
 * Q-04/Q-05: хурлын онооны нэг томьёо — зөвхөн үнэлэгдсэн хариуцагчийг дундажлана,
 * үнэлэгдээгүйг тусад нь тоолно (KPI `meeting_score`-той ижил). Модуль, жагсаалт, дашбоард бүгд үүнийг ашиглана.
 */
export type ScoredTarget = { score: number | null; status?: string };

/** Үнэлэгдсэн эсэх: оноотой ба (төлөв өгөгдсөн бол) `evaluated`. */
export function isEvaluatedTarget(t: ScoredTarget): t is ScoredTarget & { score: number } {
  return t.score !== null && (t.status === undefined || t.status === "evaluated");
}

export type ScoreSummary = {
  /** Үнэлэгдсэнүүдийн дундаж (бүхэл), үнэлэгдсэн байхгүй бол null. */
  avg: number | null;
  evaluatedCount: number;
  unevaluatedCount: number;
};

export function summarizeScores(targets: ScoredTarget[]): ScoreSummary {
  let sum = 0;
  let evaluatedCount = 0;
  for (const t of targets) {
    if (isEvaluatedTarget(t)) {
      sum += t.score;
      evaluatedCount++;
    }
  }
  return {
    avg: evaluatedCount > 0 ? Math.round(sum / evaluatedCount) : null,
    evaluatedCount,
    unevaluatedCount: targets.length - evaluatedCount,
  };
}

/** Үүргийн нэгдсэн оноо: үнэлэгдсэн хариуцагчдын дундаж; үнэлэгдсэн байхгүй бол null. */
export function calcAssignmentScore(targets: ScoredTarget[]): number | null {
  return summarizeScores(targets).avg;
}

/** Шилдэг гүйцэтгэгчдийн жагсаалтад орох доод босго: нэг 100 оноотой хүн тэргүүлэхгүй. */
export const TOP_PERFORMER_MIN_EVALUATED = 3;
