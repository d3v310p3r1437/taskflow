// Quiz оролдлогын оноо тооцоо — quiz-take.ts:finalizeAttempt-аас гаргасан цэвэр логик.

export interface AttemptQuestionRow {
  id: string;
  questionId: string;
  selectedAnswerId: string | null;
  points: number;
}

export interface AttemptScoreResult {
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
  updates: { id: string; isCorrect: boolean; pointsEarned: number }[];
}

export function scoreAttemptQuestions(
  aqRows: AttemptQuestionRow[],
  correctMap: Map<string, string>,
  passThreshold: number,
): AttemptScoreResult {
  let score = 0;
  let maxScore = 0;

  const updates: { id: string; isCorrect: boolean; pointsEarned: number }[] = [];
  for (const aq of aqRows) {
    const correctAnswerId = correctMap.get(aq.questionId);
    const isCorrect = !!aq.selectedAnswerId && !!correctAnswerId && aq.selectedAnswerId === correctAnswerId;
    const pts = aq.points ?? 1;
    const pointsEarned = isCorrect ? pts : 0;
    score    += pointsEarned;
    maxScore += pts;
    updates.push({ id: aq.id, isCorrect, pointsEarned });
  }

  const percentage = maxScore === 0 ? 0 : Math.round((score / maxScore) * 100);
  const passed = percentage >= passThreshold;

  return { score, maxScore, percentage, passed, updates };
}
