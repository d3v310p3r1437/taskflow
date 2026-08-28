import { describe, it, expect } from "vitest";
import { generateCrossword, canPlaceWord, cellKey, computeAutoSelectionParams, type GridMap } from "./generate";

function findPlacement(result: ReturnType<typeof generateCrossword>, questionId: string) {
  const p = result.placements.find((x) => x.questionId === questionId);
  if (!p) throw new Error(`placement not found for ${questionId}`);
  return p;
}

function cellsOf(p: { word: string; row: number; col: number; direction: "across" | "down" }) {
  const dr = p.direction === "down" ? 1 : 0;
  const dc = p.direction === "across" ? 1 : 0;
  const cells = new Map<string, string>();
  for (let i = 0; i < p.word.length; i++) {
    cells.set(cellKey(p.row + dr * i, p.col + dc * i), p.word[i]);
  }
  return cells;
}

// ── generateCrossword ────────────────────────────────────────────────────

describe("generateCrossword", () => {
  it("2 үг огтлолцож байрлана", () => {
    const result = generateCrossword(
      [
        { questionId: "q1", word: "APPLE" },
        { questionId: "q2", word: "PEAR" },
      ],
      10,
      10,
      1,
    );
    expect(result.placedCount).toBe(2);
    expect(result.skipped).toHaveLength(0);

    const p1 = findPlacement(result, "q1");
    const p2 = findPlacement(result, "q2");
    const cells1 = cellsOf(p1);
    const cells2 = cellsOf(p2);
    let sharedMatch = false;
    for (const [k, letter] of cells1) {
      if (cells2.has(k) && cells2.get(k) === letter) sharedMatch = true;
    }
    expect(sharedMatch).toBe(true);
  });

  it("тор дэвсгэрт багтахгүй урттай үг алгасагдана", () => {
    const result = generateCrossword(
      [{ questionId: "q1", word: "ABCDEFGHIJ" }], // 10 letters
      5,
      5,
      1,
    );
    expect(result.placedCount).toBe(0);
    expect(result.skipped[0]).toMatchObject({ questionId: "q1", reason: expect.stringContaining("багтахгүй") });
  });

  it("давхардсан хариулт алгасагдана", () => {
    const result = generateCrossword(
      [
        { questionId: "q1", word: "APPLE" },
        { questionId: "q2", word: "APPLE" },
      ],
      10,
      10,
      1,
    );
    expect(result.placedCount).toBe(1);
    expect(result.skipped).toHaveLength(1);
    expect(result.skipped[0].reason).toContain("Давхардсан");
  });

  it("огтлолцох цэгт хэвтээ+босоо хоёул эхэлбэл ижил дугаар авна", () => {
    const result = generateCrossword(
      [
        { questionId: "cat", word: "CAT" },
        { questionId: "cow", word: "COW" },
      ],
      10,
      10,
      42,
    );
    expect(result.placedCount).toBe(2);
    const pCat = findPlacement(result, "cat");
    const pCow = findPlacement(result, "cow");
    // Хоёулаа "C"-ээр эхэлдэг тул нэгнийх нь эхлэл нөгөөгийнхтэй давхцана
    expect(pCat.row).toBe(pCow.row);
    expect(pCat.col).toBe(pCow.col);
    expect(pCat.direction).not.toBe(pCow.direction);
    expect(pCat.clueNumber).toBe(pCow.clueNumber);
  });

  it("хэт жижиг тор (1x1) алдаа шидэхгүй, зүгээр алгасна", () => {
    const result = generateCrossword([{ questionId: "q1", word: "AB" }], 1, 1, 1);
    expect(result.placedCount).toBe(0);
    expect(result.skipped).toHaveLength(1);
  });

  it("хоосон grid хэмжээ (0) алдаа шидэхгүй", () => {
    const result = generateCrossword([{ questionId: "q1", word: "AB" }], 0, 0, 1);
    expect(result.placedCount).toBe(0);
    expect(result.skipped).toHaveLength(1);
  });

  it("хоосон word жагсаалт", () => {
    const result = generateCrossword([], 10, 10, 1);
    expect(result.placedCount).toBe(0);
    expect(result.skipped).toHaveLength(0);
  });

  it("огтлолцол олдоогүй үг алгасагдана (грид дэвсгэрт багтах ч холбогдох үсэггүй)", () => {
    const result = generateCrossword(
      [
        { questionId: "q1", word: "CAT" },
        { questionId: "q2", word: "DOG" }, // CAT-тай ямар ч ижил үсэггүй
      ],
      10,
      10,
      1,
    );
    expect(result.placedCount).toBe(1);
    expect(result.skipped[0]).toMatchObject({ questionId: "q2", reason: expect.stringContaining("Огтлолцол") });
  });
});

// ── generateCrossword — давтамжийн оноогоор эрэмбэлэх (хамгийн урт биш) ───

describe("generateCrossword — pool доторх давтамжийн оноогоор эхний үг сонгох", () => {
  it("хамгийн урт биш, харин бусад үгстэй хамгийн олон нийтлэг үсэгтэй үг төвд эхэлж байрлана", () => {
    // Бүх үг 3 үсэгтэй (урт тэнцүү тул хуучин "хамгийн урт" эвристик тэнцвэрийг
    // shuffle-ээр шийддэг байсан). "CAT"-ийн үсгүүд (C,A,T) пул дотор хамгийн олон
    // давтагдана (C:2, A:3, T:2 = 7 оноо) — "XQZ" бол өвөрмөц үсэгтэй (3 оноо).
    const words = [
      { questionId: "cat", word: "CAT" },
      { questionId: "cab", word: "CAB" },
      { questionId: "rat", word: "RAT" },
      { questionId: "xqz", word: "XQZ" },
    ];
    for (const seed of [1, 2, 3, 99, 12345]) {
      const result = generateCrossword(words, 10, 10, seed);
      const catPlacement = findPlacement(result, "cat");
      // Эрэмбийн эхний үг үргэлж төвд, "across" чиглэлд байрладаг (4-р алхам).
      expect(catPlacement.row).toBe(5);
      expect(catPlacement.col).toBe(3); // floor((10-3)/2) = 3
      expect(catPlacement.direction).toBe("across");
    }
  });
});

// ── computeAutoSelectionParams — автомат сонголтын хэмжээ ─────────────────

describe("computeAutoSelectionParams", () => {
  it("grid талбай томрох тусам targetCount пропорциональ өснө", () => {
    const small = computeAutoSelectionParams(10, 10);
    const large = computeAutoSelectionParams(20, 20);
    expect(large.targetCount).toBeGreaterThan(small.targetCount);
    // 20x20 талбай (400) нь 10x10 (100)-ээс ~4 дахин том тул targetCount ч ойролцоогоор ~4 дахин
    expect(large.targetCount / small.targetCount).toBeGreaterThan(3);
  });

  it("маш жижиг тор (5x5) дээр ч доод хязгаараас (MIN_TARGET_COUNT) багагүй байна", () => {
    const params = computeAutoSelectionParams(5, 5);
    expect(params.targetCount).toBeGreaterThanOrEqual(6);
    // preferredMaxLen нь maxDim-ээс хэтрэхгүй (5x5 дээр урт үг барагтаа багтахгүй)
    expect(params.preferredMaxLen).toBeLessThanOrEqual(5);
  });

  it("preferredMaxLen hэзээ ч maxDim-ээс хэтрэхгүй", () => {
    for (const [rows, cols] of [[5, 5], [8, 8], [15, 15], [30, 5]] as const) {
      const params = computeAutoSelectionParams(rows, cols);
      expect(params.preferredMaxLen).toBeLessThanOrEqual(Math.max(rows, cols));
    }
  });
});

// ── canPlaceWord — rule (c) хилийн тохиолдол ──────────────────────────────
// Зэрэгцээ (parallel) үг ХОЛБООГҮЙгээр шууд наалдахаас (мөр зайгүй) сэргийлэх ёстой,
// гэвч дор хаяж 1 мөр/багана зайтай зэрэгцээ байрлалыг хориглох ёсгүй.

describe("canPlaceWord — parallel adjacency", () => {
  it("шууд наалдсан зэрэгцээ (мөрийн зайгүй) — хориглоно", () => {
    const grid: GridMap = new Map();
    // "CAT" хэвтээ мөр2, багана2-4
    grid.set(cellKey(2, 2), "C");
    grid.set(cellKey(2, 3), "A");
    grid.set(cellKey(2, 4), "T");

    // "COT" хэвтээ мөр3 (CAT-ийн шууд доор, зайгүй) — огтлолцолгүй ч шууд наалдсан
    const ok = canPlaceWord(grid, 10, 10, "COT", 3, 2, "across");
    expect(ok).toBe(false);
  });

  it("1 мөр зайтай зэрэгцээ — зөвшөөрнө", () => {
    const grid: GridMap = new Map();
    grid.set(cellKey(2, 2), "C");
    grid.set(cellKey(2, 3), "A");
    grid.set(cellKey(2, 4), "T");

    // "COT" хэвтээ мөр4 (нэг мөр сул зайтай)
    const ok = canPlaceWord(grid, 10, 10, "COT", 4, 2, "across");
    expect(ok).toBe(true);
  });

  it("огтлолцлын цэг дээр зөрчилтэй үсэг — хориглоно", () => {
    const grid: GridMap = new Map();
    grid.set(cellKey(2, 2), "C");
    grid.set(cellKey(2, 3), "A");
    grid.set(cellKey(2, 4), "T");

    // Босоо "DOG" мөр0-2, багана3 → (2,3) дээр "A" биш "G" ирнэ (зөрчил)
    const ok = canPlaceWord(grid, 10, 10, "DOG", 0, 3, "down");
    expect(ok).toBe(false);
  });

  it("үгийн төгсгөлийн дараах нүд бөглөгдсөн бол хориглоно (наалдана)", () => {
    const grid: GridMap = new Map();
    grid.set(cellKey(2, 5), "X"); // CAT-ийн дараах нүд аль хэдийн бөглөгдсөн

    const ok = canPlaceWord(grid, 10, 10, "CAT", 2, 2, "across");
    expect(ok).toBe(false);
  });
});
