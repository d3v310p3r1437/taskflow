// Тоглогчийн crossword оноо тооцоолол — суурь оноо (зөв%) + хугацааны бонус.
// Grid хэмжээнээс шударга байлгах тул par-хугацааг нийт үсгийн тоогоор тооцно
// (том тор → илүү үсэг → илүү par-хугацаа), тиймээс жижиг тор үргэлж давуугүй.

export const CROSSWORD_SCORE_MAX_BASE = 1000;
export const CROSSWORD_SCORE_MAX_BONUS = 200;
// K1 — үсэг бичих (auto-advance-тэй тул хурдан). K2 — асуулт унших + хариулт бодох
// дундаж (үгийн уртаас үл хамааран word бүрт тэнцүү жин — уншиж бодох цаг агуулгаас
// хамаардаг, үсгийн тооноос биш).
export const CROSSWORD_PAR_SECONDS_PER_LETTER = 2; // K1
export const CROSSWORD_PAR_SECONDS_PER_WORD = 15;  // K2

export function computeParSeconds(totalLettersCount: number, wordCount: number): number {
  return totalLettersCount * CROSSWORD_PAR_SECONDS_PER_LETTER + wordCount * CROSSWORD_PAR_SECONDS_PER_WORD;
}

export interface CrosswordScoreResult {
  score: number;
  baseScore: number;
  timeBonus: number;
  parSeconds: number;
}

export function computeCrosswordScore(params: {
  correctLettersCount: number;
  totalLettersCount: number;
  wordCount: number;
  elapsedSeconds: number;
}): CrosswordScoreResult {
  const { correctLettersCount, totalLettersCount, wordCount, elapsedSeconds } = params;
  if (totalLettersCount <= 0) {
    return { score: 0, baseScore: 0, timeBonus: 0, parSeconds: 0 };
  }

  const baseScore = Math.round((correctLettersCount / totalLettersCount) * CROSSWORD_SCORE_MAX_BASE);
  const parSeconds = computeParSeconds(totalLettersCount, wordCount);
  // Зөв хариулт байхгүй үед хугацааны бонус өгөхгүй — эс бол хоосон тор шууд илгээгээд
  // "хурдан" гэдгээрээ оноо авах цоорхой үүснэ (шударга бус).
  const timeBonus = baseScore > 0 && elapsedSeconds <= parSeconds
    ? Math.round(CROSSWORD_SCORE_MAX_BONUS * (1 - elapsedSeconds / parSeconds))
    : 0;

  return { score: baseScore + timeBonus, baseScore, timeBonus, parSeconds };
}
