import { describe, it, expect } from "vitest";
import {
  generateWordSearch,
  canPlaceWord,
  cellKey,
  estimateMaxWordCount,
  RECOMMENDED_MAX_DENSITY,
  DIRECTIONS,
  type GridMap,
  type GenerateWord,
} from "./generate";

function findPlacement(result: ReturnType<typeof generateWordSearch>, wordId: string) {
  const p = result.placements.find((x) => x.wordId === wordId);
  if (!p) throw new Error(`placement not found for ${wordId}`);
  return p;
}

// ── generateWordSearch ───────────────────────────────────────────────────

describe("generateWordSearch", () => {
  it("2-3 үг бүгд байрлаж, grid дэх харгалзах нүд яг тухайн үсэгтэй таарна", () => {
    const words: GenerateWord[] = [
      { wordId: "w1", word: "МОРЬ" },
      { wordId: "w2", word: "НОХОЙ" },
      { wordId: "w3", word: "ХОНЬ" },
    ];
    const result = generateWordSearch(words, 12, 12, "mn", 1);
    expect(result.placedCount).toBe(3);
    expect(result.skipped).toHaveLength(0);

    for (const w of words) {
      const p = findPlacement(result, w.wordId);
      for (let i = 0; i < p.word.length; i++) {
        const r = p.startRow + p.dr * i, c = p.startCol + p.dc * i;
        expect(result.grid[r][c]).toBe(p.word[i]);
      }
    }
  });

  it("давхардсан үг алгасагдана", () => {
    const result = generateWordSearch(
      [
        { wordId: "w1", word: "APPLE" },
        { wordId: "w2", word: "APPLE" },
      ],
      10, 10, "en", 1,
    );
    expect(result.placedCount).toBe(1);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].reason).toContain("Давхардсан");
  });

  it("тор дэвсгэрт багтахгүй урттай үг алгасагдана", () => {
    const result = generateWordSearch(
      [{ wordId: "w1", word: "ABCDEFGHIJ" }], // 10 letters
      5, 5, "en", 1,
    );
    expect(result.placedCount).toBe(0);
    expect(result.skipped[0]).toMatchObject({ wordId: "w1", reason: expect.stringContaining("багтахгүй") });
  });

  it("хэт жижиг тор (1x1) алдаа шидэхгүй, зүгээр алгасна", () => {
    const result = generateWordSearch([{ wordId: "w1", word: "AB" }], 1, 1, "en", 1);
    expect(result.placedCount).toBe(0);
    expect(result.skipped).toHaveLength(1);
    expect(result.grid).toHaveLength(1);
  });

  it("хоосон grid хэмжээ (0) алдаа шидэхгүй", () => {
    const result = generateWordSearch([{ wordId: "w1", word: "AB" }], 0, 0, "en", 1);
    expect(result.placedCount).toBe(0);
    expect(result.skipped).toHaveLength(1);
    expect(result.grid).toHaveLength(0);
  });

  it("хоосон word жагсаалт", () => {
    const result = generateWordSearch([], 10, 10, "en", 1);
    expect(result.placedCount).toBe(0);
    expect(result.skipped).toHaveLength(0);
    expect(result.grid).toHaveLength(10);
    expect(result.grid[0]).toHaveLength(10);
  });

  it("output grid хэмжээ ямагт gridRows x gridCols, бүх нүд дүүрсэн байна", () => {
    const result = generateWordSearch([{ wordId: "w1", word: "CAT" }], 6, 8, "en", 5);
    expect(result.grid).toHaveLength(6);
    for (const row of result.grid) {
      expect(row).toHaveLength(8);
      for (const ch of row) expect(ch).toMatch(/^[A-Z]$/);
    }
  });
});

// ── 8 чиглэл ашиглагдах боломжтой ──────────────────────────────────────────

describe("generateWordSearch — 8 чиглэл бүгд ашиглагдана", () => {
  it("том тор + олон богино үгээр олон seed ажиллуулбал 8 чиглэл бүгд ядаж нэг удаа гарна", () => {
    const seenDirections = new Set<string>();
    let seed = 1;
    // Олон бага seed-ээр ажиллуулж, гарсан бүх (dr,dc) хослолыг цуглуулна.
    for (let run = 0; run < 40; run++) {
      // 20 ӨӨР 2 үсэгтэй үг (давхардалгүй тул dedup-д хасагдахгүй, бараг ямар ч
      // чиглэлд амархан багтана) — ижил үг өгвөл dedup 19-ийг нь хаяж, тест үнэндээ
      // "1 үгийг 40 удаа шалгах" болчихдог байсан тул засав.
      const words: GenerateWord[] = Array.from({ length: 20 }, (_, i) => ({
        wordId: `w${i}`,
        word: `A${String.fromCharCode(66 + i)}`, // AB, AC, AD, ...
      }));
      const result = generateWordSearch(words, 20, 20, "en", seed++);
      for (const p of result.placements) seenDirections.add(`${p.dr},${p.dc}`);
    }
    expect(seenDirections.size).toBe(DIRECTIONS.length);
    for (const dir of DIRECTIONS) expect(seenDirections.has(`${dir.dr},${dir.dc}`)).toBe(true);
  });
});

// ── canPlaceWord ────────────────────────────────────────────────────────

describe("canPlaceWord", () => {
  it("хоосон торонд аль ч чиглэлд байрлаж болно", () => {
    const grid: GridMap = new Map();
    expect(canPlaceWord(grid, 10, 10, "CAT", 2, 2, 0, 1)).toBe(true);
    expect(canPlaceWord(grid, 10, 10, "CAT", 2, 2, 1, 1)).toBe(true);
    expect(canPlaceWord(grid, 10, 10, "CAT", 9, 9, -1, -1)).toBe(true);
  });

  it("grid-ээс гадуур гарвал false", () => {
    const grid: GridMap = new Map();
    expect(canPlaceWord(grid, 5, 5, "CAT", 0, 4, 0, 1)).toBe(false); // мөр0 3 үсэг баруун тийш 5 багана дэвсгэрт багтахгүй
    expect(canPlaceWord(grid, 5, 5, "CAT", 4, 4, 1, 1)).toBe(false); // диагональ доош/баруун тийш гарна
  });

  it("зөрчилтэй давхцал (өөр үсэг) — хориглоно", () => {
    const grid: GridMap = new Map();
    grid.set(cellKey(2, 2), "X");
    expect(canPlaceWord(grid, 10, 10, "CAT", 2, 2, 0, 1)).toBe(false);
  });

  it("яг тохирсон давхцал (өөр чиглэлийн үг огтолж) — зөвшөөрнө", () => {
    const grid: GridMap = new Map();
    // "CAT" хэвтээ мөр2, багана2-4 аль хэдийн байрласан
    grid.set(cellKey(2, 2), "C");
    grid.set(cellKey(2, 3), "A");
    grid.set(cellKey(2, 4), "T");
    // Босоо "TAG" багана4-өөс дээш эхэлж мөр2 дээр "T"-тэй таарна
    expect(canPlaceWord(grid, 10, 10, "TAG", 2, 4, 1, 0)).toBe(true);
  });

  it("зэрэгцээ шууд наалдсан ч зөвшөөрнө (crossword-оос ялгаатай, огтлолцол шаардахгүй)", () => {
    const grid: GridMap = new Map();
    grid.set(cellKey(2, 2), "C");
    grid.set(cellKey(2, 3), "A");
    grid.set(cellKey(2, 4), "T");
    // "DOG" мөр3 (CAT-ийн шууд доор, зайгүй, огтлолцолгүй) — word search-д асуудалгүй
    expect(canPlaceWord(grid, 10, 10, "DOG", 3, 2, 0, 1)).toBe(true);
  });
});

// ── estimateMaxWordCount ────────────────────────────────────────────────

describe("estimateMaxWordCount", () => {
  it("grid талбай томрох тусам зөвлөмжийн үгийн тоо өснө", () => {
    const small = estimateMaxWordCount(10, 10, 7);
    const large = estimateMaxWordCount(20, 20, 7);
    expect(large).toBeGreaterThan(small);
  });

  it("дундаж урт ихсэх тусам зөвлөмжийн үгийн тоо буурна", () => {
    const shortWords = estimateMaxWordCount(15, 15, 4);
    const longWords = estimateMaxWordCount(15, 15, 10);
    expect(shortWords).toBeGreaterThan(longWords);
  });
});

// ── Эмпирик дүүргэлт/байршуулалтын хувь ────────────────────────────────
// Crossword-ийн Үе 2-т хийсэн шиг бодит хэмжээст (~500 үг) синтетик өгөгдлөөр туршиж,
// нягтрал (нийт үсгийн урт / grid талбай) ихсэх тусам байршуулалтын амжилтын хувь хэрхэн
// буурдгийг тооцоолно. Word search-д crossword шиг "хоосон нүдний хувь" биш — бүх нүд
// эцэст нь filler-ээр дүүрдэг тул харин "хэдэн хувь үг бодитоор байрлаж чадсан" нь чухал.

function makeSyntheticWords(count: number, seed: number): GenerateWord[] {
  // mulberry32-той адил энгийн LCG — тестийн дотоод хэрэгцээнд детерминист санамсаргүй урт/үсэг.
  let a = seed >>> 0;
  const rnd = () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const letters = "АБВГДЕЖЗИКЛМНОПРСТУФХЦЧШ".split(""); // crossword-той төстэй кирилл дэд олонлог
  const words: GenerateWord[] = [];
  const seen = new Set<string>();
  let i = 0;
  while (words.length < count && i < count * 5) {
    i++;
    // Дундаж урт ~7 болгох тархалт (crossword-ийн бодит 500 асуултын дундаж 7.35-тай төстэй)
    const len = 4 + Math.floor(rnd() * 8); // 4..11
    let word = "";
    for (let k = 0; k < len; k++) word += letters[Math.floor(rnd() * letters.length)];
    if (seen.has(word)) continue;
    seen.add(word);
    words.push({ wordId: `w${words.length}`, word });
  }
  return words;
}

describe("generateWordSearch — эмпирик нягтрал/байршуулалтын хувь", () => {
  it("нягтралын шатлалаар байршуулалтын амжилтын хувийг хэмжинэ (тайлан + доод хязгаар шалгалт)", () => {
    // 1000 синтетик үгээр (дундаж урт ~7.5, crossword-ийн бодит 500 асуултын сангийн 7.35-тай
    // төстэй) 10x10-25x25 grid дээр 15%-200% нягтралаар туршсан бодит эмпирик судалгаагаар:
    // ~75% нягтрал хүртэл БҮХ grid хэмжээгээр 90-100% байршуулалтын хувь хадгалагддаг (crossword-
    // ийн ~7 нүд/үг = ойролцоогоор ~14% нягтралтай харьцуулахад ~5 дахин илүү нягт байрлуулж
    // чаддаг нь — 8 чиглэл + давхцал чөлөөтэй зөвшөөрдөг зөөлөн canPlace дүрмийн үр дүн).
    // 85%+ нягтралд бүх grid хэмжээгээр тогтвортой 90%-с доош унадаг (10x10 дээр ~82% хүртэл).
    const gridSizes: Array<[number, number]> = [[10, 10], [15, 15], [20, 20], [25, 25]];
    const allWords = makeSyntheticWords(1000, 42);
    const avgLen = allWords.reduce((s, w) => s + w.word.length, 0) / allWords.length;

    const report: string[] = [`дундаж урт=${avgLen.toFixed(2)}`];
    const lowDensityRates: number[] = [];

    for (const [rows, cols] of gridSizes) {
      const area = rows * cols;
      for (const targetDensity of [0.25, 0.5, RECOMMENDED_MAX_DENSITY, 0.9]) {
        const wordCount = Math.max(1, Math.floor((area * targetDensity) / avgLen));
        const words = allWords.slice(0, Math.min(wordCount, allWords.length));

        // Санамсаргүй хэлбэлзлийг тэгшлэхийн тулд 8 seed-ээр дундажлана.
        let placedSum = 0;
        for (let s = 1; s <= 8; s++) {
          const result = generateWordSearch(words, rows, cols, "mn", s * 1000 + rows);
          placedSum += result.placedCount;
        }
        const placedRate = placedSum / (8 * words.length);
        report.push(
          `${rows}x${cols} нягтрал=${(targetDensity * 100).toFixed(0)}% ` +
          `үг=${words.length} байршуулалт=${(placedRate * 100).toFixed(1)}%`,
        );
        if (targetDensity <= RECOMMENDED_MAX_DENSITY) lowDensityRates.push(placedRate);
      }
    }

    console.log("[wordsearch эмпирик тайлан]\n" + report.join("\n"));

    // RECOMMENDED_MAX_DENSITY хүртэлх нягтралд дунджаар ≥90% байршуулалтын хувь хадгалагдана.
    const avgLowDensityRate = lowDensityRates.reduce((s, r) => s + r, 0) / lowDensityRates.length;
    expect(avgLowDensityRate).toBeGreaterThanOrEqual(0.9);
  });
});
