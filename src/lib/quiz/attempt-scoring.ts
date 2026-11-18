// Quiz оролдлогын оноо тооцоо — quiz-take.ts:finalizeAttempt-аас гаргасан цэвэр логик.

export interface AttemptQuestionRow {
  id: string;
  questionId: string;
  selectedAnswerId: string | null;
  points: number;
}

export interface AttemptScoreUpdate {
  id: string;
  isCorrect: boolean;
  pointsEarned: number;
  /** QUIZ-005 / Q-14: илгээх үеийн оноо ба зөв хариултын snapshot. */
  pointsPossible: number;
  correctAnswerId: string | null;
}

export interface AttemptScoreResult {
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  updates: AttemptScoreUpdate[];
}

/** QUIZ-013: харуулах хувь доош тоймлогдоно (79.5 → 79) — тэнцэх босготой зөрчилдөхгүй. */
export function attemptPercentage(score: number, maxScore: number): number {
  return maxScore === 0 ? 0 : Math.floor((score * 100) / maxScore);
}

/** QUIZ-013: тэнцэлтийг тойруулгагүй, яг харьцаагаар (score/max ≥ threshold%). */
export function attemptPassed(score: number, maxScore: number, passThreshold: number): boolean {
  return maxScore > 0 && score * 100 >= passThreshold * maxScore;
}

export function scoreAttemptQuestions(
  aqRows: AttemptQuestionRow[],
  correctMap: Map<string, string>,
  passThreshold: number,
): AttemptScoreResult {
  let score = 0;
  let maxScore = 0;

  const updates: AttemptScoreUpdate[] = [];
  for (const aq of aqRows) {
    const correctAnswerId = correctMap.get(aq.questionId) ?? null;
    const isCorrect = !!aq.selectedAnswerId && !!correctAnswerId && aq.selectedAnswerId === correctAnswerId;
    const pts = aq.points ?? 1;
    const pointsEarned = isCorrect ? pts : 0;
    score    += pointsEarned;
    maxScore += pts;
    updates.push({ id: aq.id, isCorrect, pointsEarned, pointsPossible: pts, correctAnswerId });
  }

  return {
    score, maxScore,
    percentage: attemptPercentage(score, maxScore),
    passed: attemptPassed(score, maxScore, passThreshold),
    updates,
  };
}
