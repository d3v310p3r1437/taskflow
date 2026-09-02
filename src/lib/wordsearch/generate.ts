// Word search grid generation — 8 чиглэлтэй санамсаргүй байршуулалт. Цэвэр функц
// (side-effect-гүй), unit test боломжтой. Crossword-ийн generate.ts-тэй ижил хэв маягтай
// (seeded PRNG, dedup → урт filter → эрэмбэлэлт → байрлуулах давталт → skip шалтгаан),
// гэхдээ байршуулах дүрэм ХЯЛБАРЧИЛСАН: огтлолцол шаардахгүй, зөвхөн зөрчилгүй байхад
// анхаарна (crossword шиг хажуугийн үг наалдахаас сэргийлэх дүрэм байхгүй).

import type { WordSearchLanguage } from "@/db/schema/wordsearch";

export type GenerateWord = {
  wordId: string;
  /** wordNormalized — зөвхөн тухайн хэлний цагаан толгой, зай/тэмдэггүй */
  word: string;
};

export type PlacedWord = {
  wordId: string;
  word: string;
  startRow: number;
  startCol: number;
  dr: number;
  dc: number;
};

export type SkippedWord = {
  wordId: string;
  reason: string;
};

export type GenerateResult = {
  placements: PlacedWord[];
  /** Бүрэн дүүргэсэн matrix — үгийн үсэг + filler хоёуланг агуулна */
  grid: string[][];
  placedCount: number;
  skipped: SkippedWord[];
};

const REASON_DUPLICATE = "Давхардсан үг.";
const REASON_TOO_LONG  = "Тор дэвсгэрт багтахгүй урттай.";
const REASON_NO_FIT     = "Байршуулах зай олдсонгүй.";

// ── 8 чиглэл — (dr, dc) ∈ {-1,0,1}² \ {(0,0)} ─────────────────────
// Мөр (row) доош, багана (col) баруун тийш өсдөг координатын дүрмээр.
export const DIRECTIONS: ReadonlyArray<{ dr: -1 | 0 | 1; dc: -1 | 0 | 1 }> = [
  { dr: 0, dc: 1 },   // E  — зүүнээс баруун
  { dr: 0, dc: -1 },  // W  — баруунаас зүүн
  { dr: 1, dc: 0 },   // S  — дээрээс доош
  { dr: -1, dc: 0 },  // N  — доороос дээш
  { dr: 1, dc: 1 },   // SE — ↘ зүүн дээрээс баруун доош
  { dr: -1, dc: -1 }, // NW — ↖ (SE-ийн эсрэг)
  { dr: 1, dc: -1 },  // SW — ↙ баруун дээрээс зүүн доош
  { dr: -1, dc: 1 },  // NE — ↗ (SW-ийн эсрэг)
];

export const DEFAULT_MAX_ATTEMPTS_PER_WORD = 80;

// ── Автомат зөвлөмжийн нягтрал ─────────────────────────────────────
// Эмпирикээр (1000 синтетик үг, дундаж урт ~7.5, grid 10x10-25x25, нягтрал бүрд 5-8 seed
// дундажилсан) тогтоосон: нийт үсгийн урт/grid талбайн харьцаа ("нягтрал") ~75% хүртэл
// БҮХ grid хэмжээгээр байршуулалтын хувь 90-100% хадгалагддаг (crossword-ийн 2-чиглэлт,
// огтлолцол-шаардсан дүрэмтэй харьцуулахад word search-ийн 8 чиглэл + давхцал чөлөөтэй
// зөвшөөрдөг зөөлөн canPlace дүрэм ойролцоогоор 2 дахин илүү нягт байрлуулж чаддаг).
// 80%-с дээш орвол grid хэмжээнээс хамааран 81-99% хооронд савлаж эхэлдэг, 85%-с дээш бол
// бүх grid хэмжээгээр тогтвортой 90%-с доош унадаг тул 75%-ийг аюулгүй дээд хязгаар болгов.
// Доор — хатуу хязгаар БИШ, UI-д "санал болгох дээд тоо" hint болгон ашиглана (админ өөрөө
// илүү их сонгож болно, зүгээр skip их гарна).
export const RECOMMENDED_MAX_DENSITY = 0.75;

export function estimateMaxWordCount(gridRows: number, gridCols: number, avgWordLength: number): number {
  if (avgWordLength <= 0) return 0;
  return Math.max(1, Math.floor((gridRows * gridCols * RECOMMENDED_MAX_DENSITY) / avgWordLength));
}

// ── Seeded PRNG (mulberry32) — детерминист, cross-platform ────────
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle<T>(arr: T[], rng: () => number): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** cellKey → filled letter. Standalone (биш closure) тул canPlaceWord-г шууд unit test хийж болно. */
export type GridMap = Map<string, string>;

export function cellKey(row: number, col: number): string {
  return `${row},${col}`;
}

const MN_ALPHABET = "АБВГДЕЁЖЗИЙКЛМНОӨПРСТУҮФХЦЧШЩЪЫЬЭЮЯ".split("");
const EN_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

function alphabetFor(language: WordSearchLanguage): string[] {
  return language === "mn" ? MN_ALPHABET : EN_ALPHABET;
}

/**
 * Тухайн word-ийг (row,col)-с эхлэн (dr,dc) чиглэлд байрлуулж болох эсэхийг шалгана.
 * Дүрэм (crossword-оос ХЯЛБАРЧИЛСАН — огтлолцол шаардахгүй, хажуугийн наалдалт зөвшөөрнө):
 * замын дагуух нүд бүр ХООСОН эсвэл ЯГ тухайн үсэгтэй тохирсон байх ёстой.
 */
export function canPlaceWord(
  grid: GridMap,
  gridRows: number,
  gridCols: number,
  word: string,
  row: number,
  col: number,
  dr: number,
  dc: number,
): boolean {
  for (let i = 0; i < word.length; i++) {
    const r = row + dr * i, c = col + dc * i;
    if (r < 0 || r >= gridRows || c < 0 || c >= gridCols) return false;
    const existing = grid.get(cellKey(r, c));
    if (existing !== undefined && existing !== word[i]) return false;
  }
  return true;
}

export function generateWordSearch(
  words: GenerateWord[],
  gridRows: number,
  gridCols: number,
  language: WordSearchLanguage,
  seed: number = Date.now(),
  maxAttemptsPerWord: number = DEFAULT_MAX_ATTEMPTS_PER_WORD,
): GenerateResult {
  const rng = createRng(seed);
  const skipped: SkippedWord[] = [];

  // 1. Давхардал шүүх (эхнийхийг үлдээнэ)
  const seenWords = new Set<string>();
  const deduped: GenerateWord[] = [];
  for (const w of words) {
    if (seenWords.has(w.word)) {
      skipped.push({ wordId: w.wordId, reason: REASON_DUPLICATE });
      continue;
    }
    seenWords.add(w.word);
    deduped.push(w);
  }

  if (gridRows <= 0 || gridCols <= 0) {
    for (const w of deduped) skipped.push({ wordId: w.wordId, reason: REASON_TOO_LONG });
    return { placements: [], grid: [], placedCount: 0, skipped };
  }

  // 2. Урьдчилан хэт урт үгсийг шүүх (аль ч чиглэлд огт багтахгүй)
  const maxDim = Math.max(gridRows, gridCols);
  const fitting: GenerateWord[] = [];
  for (const w of deduped) {
    if (w.word.length > maxDim || w.word.length < 1) {
      skipped.push({ wordId: w.wordId, reason: REASON_TOO_LONG });
    } else {
      fitting.push(w);
    }
  }

  // 3. Seed-тэй shuffle, дараа нь уртаар нь БУУРАХААР эрэмбэлнэ (тэнцвэл shuffle дараалал) —
  // урт үг богино үгээс байрлуулахад хэцүү тул эхэлж оролдоно.
  const shuffled = shuffle(fitting, rng);
  const ordered = shuffled
    .map((w, idx) => ({ w, idx }))
    .sort((a, b) => b.w.word.length - a.w.word.length || a.idx - b.idx)
    .map((x) => x.w);

  const grid: GridMap = new Map();
  const placements: PlacedWord[] = [];

  // 4. Үг бүрд N удаа: санамсаргүй чиглэл + тухайн чиглэл/уртад нийцэх хүрээнд санамсаргүй
  // эхлэх координат сонгож canPlaceWord шалгана (grid-ээс гадуур эхлэл огт сонгогдохгүй).
  for (const w of ordered) {
    let placed = false;
    for (let attempt = 0; attempt < maxAttemptsPerWord && !placed; attempt++) {
      const dir = DIRECTIONS[Math.floor(rng() * DIRECTIONS.length)];
      const len = w.word.length;

      const rowMin = dir.dr === 1 ? 0 : dir.dr === -1 ? len - 1 : 0;
      const rowMax = dir.dr === 1 ? gridRows - len : dir.dr === -1 ? gridRows - 1 : gridRows - 1;
      const colMin = dir.dc === 1 ? 0 : dir.dc === -1 ? len - 1 : 0;
      const colMax = dir.dc === 1 ? gridCols - len : dir.dc === -1 ? gridCols - 1 : gridCols - 1;
      if (rowMin > rowMax || colMin > colMax) continue; // энэ чиглэлд багтахгүй

      const row = rowMin + Math.floor(rng() * (rowMax - rowMin + 1));
      const col = colMin + Math.floor(rng() * (colMax - colMin + 1));

      if (canPlaceWord(grid, gridRows, gridCols, w.word, row, col, dir.dr, dir.dc)) {
        for (let i = 0; i < len; i++) {
          grid.set(cellKey(row + dir.dr * i, col + dir.dc * i), w.word[i]);
        }
        placements.push({ wordId: w.wordId, word: w.word, startRow: row, startCol: col, dr: dir.dr, dc: dir.dc });
        placed = true;
      }
    }
    if (!placed) skipped.push({ wordId: w.wordId, reason: REASON_NO_FIT });
  }

  // 5. Хоосон нүд бүрийг хэлнээс хамааран санамсаргүй үсгээр дүүргэнэ.
  const alphabet = alphabetFor(language);
  const gridArr: string[][] = [];
  for (let r = 0; r < gridRows; r++) {
    const rowArr: string[] = [];
    for (let c = 0; c < gridCols; c++) {
      const existing = grid.get(cellKey(r, c));
      rowArr.push(existing ?? alphabet[Math.floor(rng() * alphabet.length)]);
    }
    gridArr.push(rowArr);
  }

  return { placements, grid: gridArr, placedCount: placements.length, skipped };
}
