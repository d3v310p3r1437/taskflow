// Crossword grid generation — greedy intersection-scoring. Цэвэр функц (side-effect-гүй),
// unit test боломжтой. Санамсаргүй эрэмбэ ашигладаг тул seed дамжуулж болно (дахин
// generate хийхэд өөр үр дүн гарна — энэ санаатай, "Дахин үүсгэх" товчны учир шалтгаан).

export type Direction = "across" | "down";

export type GenerateWord = {
  questionId: string;
  /** answerNormalized — зөвхөн том үсэг кирилл, зай/тэмдэггүй */
  word: string;
};

export type PlacedWord = {
  questionId: string;
  word: string;
  row: number;
  col: number;
  direction: Direction;
  clueNumber: number;
};

export type SkippedWord = {
  questionId: string;
  reason: string;
};

export type GenerateResult = {
  placements: PlacedWord[];
  placedCount: number;
  skipped: SkippedWord[];
};

const REASON_DUPLICATE     = "Давхардсан хариулт.";
const REASON_TOO_LONG      = "Тор дэвсгэрт багтахгүй урттай.";
const REASON_NO_FIT        = "Огтлолцол/зай олдсонгүй.";

// ── Автомат сонголтын хэмжээ тооцоолол ────────────────────────────
// Grid-д хэдэн асуулт өгөх, ямар урттайг илүүд үзэхийг тор ТАЛБАЙД тохируулж
// тооцно. Бодит 500 асуултын сангаар (дундаж урт 7.35), 5x5-25x25 торуудаар
// empirically тохируулсан: ~7 нүд/үг харьцаа ямар ч grid хэмжээнд ~41-50%
// тогтвортой дүүргэлт өгдөг (өмнө нь тогтмол 200 өгдөг байсан үед 15x15 дээр
// ердөө ~7.5% байсан — grid багтаамжаас 10+ дахин их санал болгож байсан).
export const TARGET_CELLS_PER_WORD = 7;
export const MIN_TARGET_COUNT = 6;

export type AutoSelectionParams = {
  /** generateCrossword-д өгөх зорилтот асуултын тоо (grid талбайд тохирсон) */
  targetCount: number;
  /** Энэ уртаас доош үгсийг илүүд үзнэ (урт үг зай их эзэлж, огтлолцох магадлал бага) */
  preferredMaxLen: number;
};

export function computeAutoSelectionParams(gridRows: number, gridCols: number): AutoSelectionParams {
  const maxDim = Math.max(gridRows, gridCols);
  const area = gridRows * gridCols;
  const targetCount = Math.max(MIN_TARGET_COUNT, Math.round(area / TARGET_CELLS_PER_WORD));
  const preferredMaxLen = Math.min(maxDim, Math.max(4, Math.round(Math.sqrt(area) * 0.6)));
  return { targetCount, preferredMaxLen };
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

/**
 * Тухайн word-ийг (row,col)-с эхлэн direction чиглэлд байрлуулж болох эсэхийг шалгана.
 * Дүрэм: (1) замын дагуух нүд бүр хоосон эсвэл яг тухайн үсэгтэй тохирсон байх ёстой,
 * (2) эхлэлийн өмнөх / төгсгөлийн дараах нүд хоосон байх ёстой (үг наалдахаас сэргийлнэ),
 * (3) огтлолцлын цэг биш шинэ нүд бүрийн перпендикуляр хөрш хоосон байх ёстой (шууд
 * наалдсан зэрэгцээ үг үүсэхээс сэргийлнэ — >=1 мөр/багана зайтай зэрэгцээ үгэнд нөлөөгүй).
 */
export function canPlaceWord(
  grid: GridMap,
  gridRows: number,
  gridCols: number,
  word: string,
  row: number,
  col: number,
  direction: Direction,
): boolean {
  const dr = direction === "down" ? 1 : 0;
  const dc = direction === "across" ? 1 : 0;
  const inBounds = (r: number, c: number) => r >= 0 && r < gridRows && c >= 0 && c < gridCols;

  const beforeR = row - dr, beforeC = col - dc;
  if (inBounds(beforeR, beforeC) && grid.has(cellKey(beforeR, beforeC))) return false;
  const afterR = row + dr * word.length, afterC = col + dc * word.length;
  if (inBounds(afterR, afterC) && grid.has(cellKey(afterR, afterC))) return false;

  for (let i = 0; i < word.length; i++) {
    const r = row + dr * i, c = col + dc * i;
    if (!inBounds(r, c)) return false;
    const existing = grid.get(cellKey(r, c));
    if (existing !== undefined) {
      if (existing !== word[i]) return false;
      continue; // огтлолцлын цэг — перпендикуляр хөрш шалгах шаардлагагүй
    }
    const perp1R = r + dc, perp1C = c + dr;
    const perp2R = r - dc, perp2C = c - dr;
    if (inBounds(perp1R, perp1C) && grid.has(cellKey(perp1R, perp1C))) return false;
    if (inBounds(perp2R, perp2C) && grid.has(cellKey(perp2R, perp2C))) return false;
  }
  return true;
}

type InternalPlacement = {
  questionId: string;
  word: string;
  row: number;
  col: number;
  direction: Direction;
};

type Candidate = { row: number; col: number; direction: Direction; overlapCount: number };

export function generateCrossword(
  words: GenerateWord[],
  gridRows: number,
  gridCols: number,
  seed: number = Date.now(),
): GenerateResult {
  const rng = createRng(seed);
  const skipped: SkippedWord[] = [];

  // 1. Давхардал шүүх (эхнийхийг үлдээнэ)
  const seenWords = new Set<string>();
  const deduped: GenerateWord[] = [];
  for (const w of words) {
    if (seenWords.has(w.word)) {
      skipped.push({ questionId: w.questionId, reason: REASON_DUPLICATE });
      continue;
    }
    seenWords.add(w.word);
    deduped.push(w);
  }

  if (gridRows <= 0 || gridCols <= 0) {
    for (const w of deduped) skipped.push({ questionId: w.questionId, reason: REASON_TOO_LONG });
    return { placements: [], placedCount: 0, skipped };
  }

  // 2. Урьдчилан хэт урт үгсийг шүүх (аль ч чиглэлд багтахгүй)
  const maxDim = Math.max(gridRows, gridCols);
  const fitting: GenerateWord[] = [];
  for (const w of deduped) {
    if (w.word.length > maxDim || w.word.length < 1) {
      skipped.push({ questionId: w.questionId, reason: REASON_TOO_LONG });
    } else {
      fitting.push(w);
    }
  }

  // 3. Seed-тэй shuffle, дараа нь pool доторх үсгийн НИЙТ ДАВТАМЖИЙН оноогоор буурахаар
  // эрэмбэлнэ (тэнцвэл shuffle дараалал). Хамгийн УРТ биш, харин pool-ын БУСАД үгстэй
  // хамгийн олон ОГТЛОЛЦОХ боломжтой (түгээмэл үсэгтэй) үгийг эхэлж байрлуулах нь
  // дараагийн үгсэд илүү олон crossing цэг үлдээдэг болохыг бодит өгөгдлөөр баталгаажуулсан.
  const letterFreq = new Map<string, number>();
  for (const w of fitting) for (const ch of w.word) letterFreq.set(ch, (letterFreq.get(ch) ?? 0) + 1);
  const freqScore = (word: string) => {
    let score = 0;
    for (const ch of new Set(word)) score += letterFreq.get(ch) ?? 0;
    return score;
  };

  const shuffled = shuffle(fitting, rng);
  const ordered = shuffled
    .map((w, idx) => ({ w, idx, score: freqScore(w.word) }))
    .sort((a, b) => b.score - a.score || a.idx - b.idx)
    .map((x) => x.w);

  if (ordered.length === 0) {
    return { placements: [], placedCount: 0, skipped };
  }

  const grid: GridMap = new Map();
  const key = cellKey;
  const placements: InternalPlacement[] = [];
  const canPlace = (word: string, row: number, col: number, direction: Direction) =>
    canPlaceWord(grid, gridRows, gridCols, word, row, col, direction);

  function place(word: string, row: number, col: number, direction: Direction) {
    const dr = direction === "down" ? 1 : 0;
    const dc = direction === "across" ? 1 : 0;
    for (let i = 0; i < word.length; i++) {
      grid.set(key(row + dr * i, col + dc * i), word[i]);
    }
  }

  // 4. Эрэмбийн эхний (хамгийн өндөр давтамжийн оноотой) үгийг төвд байрлуулна
  const first = ordered[0];
  let firstDirection: Direction | null = null;
  if (first.word.length <= gridCols) firstDirection = "across";
  else if (first.word.length <= gridRows) firstDirection = "down";

  if (!firstDirection) {
    skipped.push({ questionId: first.questionId, reason: REASON_TOO_LONG });
  } else {
    const row = firstDirection === "across"
      ? Math.floor(gridRows / 2)
      : Math.floor((gridRows - first.word.length) / 2);
    const col = firstDirection === "across"
      ? Math.floor((gridCols - first.word.length) / 2)
      : Math.floor(gridCols / 2);
    place(first.word, row, col, firstDirection);
    placements.push({ questionId: first.questionId, word: first.word, row, col, direction: firstDirection });
  }

  // 5. Дараагийн үг бүрд — өнөөгийн grid дэх адил үсэгтэй нүд бүрээр огтлолцлын
  // нэр дэвшигчийг олж, хамгийн олон одоогийн давхцалтайг сонгоно.
  for (let idx = 1; idx < ordered.length; idx++) {
    const w = ordered[idx];
    const candidates: Candidate[] = [];

    for (const [gridKey, letter] of grid.entries()) {
      const [gr, gc] = gridKey.split(",").map(Number);
      for (let i = 0; i < w.word.length; i++) {
        if (w.word[i] !== letter) continue;

        // Across: тухайн үсэг i-байрлалд ирэхээр эхлэлийг тооцно
        const acrossRow = gr, acrossCol = gc - i;
        if (canPlace(w.word, acrossRow, acrossCol, "across")) {
          candidates.push({ row: acrossRow, col: acrossCol, direction: "across", overlapCount: countOverlap(w.word, acrossRow, acrossCol, "across") });
        }
        // Down
        const downRow = gr - i, downCol = gc;
        if (canPlace(w.word, downRow, downCol, "down")) {
          candidates.push({ row: downRow, col: downCol, direction: "down", overlapCount: countOverlap(w.word, downRow, downCol, "down") });
        }
      }
    }

    if (candidates.length === 0) {
      skipped.push({ questionId: w.questionId, reason: REASON_NO_FIT });
      continue;
    }

    const maxOverlap = candidates.reduce((mx, c) => (c.overlapCount > mx ? c.overlapCount : mx), 0);
    const best = shuffle(candidates.filter((c) => c.overlapCount === maxOverlap), rng)[0];
    place(w.word, best.row, best.col, best.direction);
    placements.push({ questionId: w.questionId, word: w.word, row: best.row, col: best.col, direction: best.direction });
  }

  function countOverlap(word: string, row: number, col: number, direction: Direction): number {
    const dr = direction === "down" ? 1 : 0;
    const dc = direction === "across" ? 1 : 0;
    let n = 0;
    for (let i = 0; i < word.length; i++) {
      if (grid.has(key(row + dr * i, col + dc * i))) n++;
    }
    return n;
  }

  // 6. Дугаарлалт — бүх байрласан үгсийн эхлэх координатыг (row,col) эрэмбээр
  // дугаарлана; нэг нүднээс across+down хоёул эхэлбэл ижил дугаар авна.
  const startPoints = new Map<string, number>();
  const sortedStarts = [...new Set(placements.map((p) => key(p.row, p.col)))]
    .map((k) => k.split(",").map(Number) as [number, number])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  sortedStarts.forEach(([r, c], i) => startPoints.set(key(r, c), i + 1));

  const result: PlacedWord[] = placements.map((p) => ({
    questionId: p.questionId,
    word: p.word,
    row: p.row,
    col: p.col,
    direction: p.direction,
    clueNumber: startPoints.get(key(p.row, p.col))!,
  }));

  return { placements: result, placedCount: result.length, skipped };
}
