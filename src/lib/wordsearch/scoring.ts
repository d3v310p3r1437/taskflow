// Тоглогчийн word search оноо тооцоолол — суурь оноо (олдсон%) + хугацааны бонус.
// Crossword-ийн scoring.ts-той ижил санаа (par-хугацаанаас хурдан бол бонус), гэхдээ
// per-letter нэмэлт ХЭРЭГГҮЙ — энд "бичих" биш "торон дотроос хайж олох" тул нэг үгэнд
// нэг тогтмол par-хугацаа хангалттай.

export const WORDSEARCH_SCORE_MAX_BASE = 1000;
export const WORDSEARCH_SCORE_MAX_BONUS = 200;
// Бодит тоглолтод торон дотроос үг хайхад бичихээс (crossword) хамаагүй удаан ordoo тул
// 15 сек/үг хэт хатуу байсан — бараг хэн ч бонус аваагүй (жишээ: 10 үг = 150 сек нийт
// хугацаанд БҮХ үгийг олж ИЛГЭЭХ ёстой байсан). 30 сек/үг болгож 2 дахин сунгав (15 үгтэй
// бол 7:30 хүртэл хугацаанд илгээвэл бонус тооцогдоно).
export const WORDSEARCH_PAR_SECONDS_PER_WORD = 30;

export function computeWordSearchParSeconds(totalWordsCount: number): number {
  return totalWordsCount * WORDSEARCH_PAR_SECONDS_PER_WORD;
}

export interface WordSearchScoreResult {
  score: number;
  baseScore: number;
  timeBonus: number;
  parSeconds: number;
}

export function computeWordSearchScore(params: {
  foundWordsCount: number;
  totalWordsCount: number;
  elapsedSeconds: number;
}): WordSearchScoreResult {
  const { foundWordsCount, totalWordsCount, elapsedSeconds } = params;
  if (totalWordsCount <= 0) {
    return { score: 0, baseScore: 0, timeBonus: 0, parSeconds: 0 };
  }

  const baseScore = Math.round((foundWordsCount / totalWordsCount) * WORDSEARCH_SCORE_MAX_BASE);
  const parSeconds = computeWordSearchParSeconds(totalWordsCount);
  // Ганц ч үг олоогүй бол хугацааны бонус өгөхгүй — эс бол хоосон илгээгээд "хурдан" гэдгээрээ
  // оноо авах цоорхой үүснэ (шударга бус, crossword-ийн ижил дүрэм).
  const timeBonus = baseScore > 0 && elapsedSeconds <= parSeconds
    ? Math.round(WORDSEARCH_SCORE_MAX_BONUS * (1 - elapsedSeconds / parSeconds))
    : 0;

  return { score: baseScore + timeBonus, baseScore, timeBonus, parSeconds };
}
