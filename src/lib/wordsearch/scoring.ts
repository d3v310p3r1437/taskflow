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

// ── RM-08 (U-16): race mode ───────────────────────────────────────
// A word belongs to whoever finds it first, so the score is simply the number of claimed words
// (no time bonus — the race already rewards speed). Ties: the player who claimed their last word
// earlier ranks higher (U-16 decision 2026-12-11).
export type WordSearchModeValue = import("@/db/schema/wordsearch").WordSearchMode;

export function computeWordSearchScoreForMode(
  mode: WordSearchModeValue,
  params: { foundWordsCount: number; totalWordsCount: number; elapsedSeconds: number },
): WordSearchScoreResult {
  if (mode === "race") {
    return { score: params.foundWordsCount, baseScore: params.foundWordsCount, timeBonus: 0, parSeconds: 0 };
  }
  return computeWordSearchScore(params);
}

/** Shared by the live and the final leaderboard so both panels always agree on the order. */
export function compareWordSearchRows(
  mode: WordSearchModeValue,
  a: { score: number; foundWordsCount: number; elapsedSeconds: number; lastFoundAt: number | null },
  b: { score: number; foundWordsCount: number; elapsedSeconds: number; lastFoundAt: number | null },
): number {
  if (mode === "race") {
    return b.score - a.score || (a.lastFoundAt ?? Infinity) - (b.lastFoundAt ?? Infinity);
  }
  return b.score - a.score || b.foundWordsCount - a.foundWordsCount || a.elapsedSeconds - b.elapsedSeconds;
}
