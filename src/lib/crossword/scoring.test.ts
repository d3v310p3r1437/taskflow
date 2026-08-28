import { describe, it, expect } from "vitest";
import { computeCrosswordScore, computeParSeconds } from "./scoring";

describe("computeParSeconds", () => {
  it("нийт үсгийн тоо × 2 + үгийн тоо × 15", () => {
    expect(computeParSeconds(30, 5)).toBe(30 * 2 + 5 * 15); // 60+75=135
  });
  it("0 үг/үсэг → 0 сек", () => {
    expect(computeParSeconds(0, 0)).toBe(0);
  });
});

describe("computeCrosswordScore", () => {
  it("100% зөв, par хугацаанд яг тэнцүү дуусгасан → бонус 0 (яг захад)", () => {
    const r = computeCrosswordScore({ correctLettersCount: 30, totalLettersCount: 30, wordCount: 5, elapsedSeconds: 135 });
    expect(r.baseScore).toBe(1000);
    expect(r.parSeconds).toBe(135);
    expect(r.timeBonus).toBe(0); // elapsed === par → (1 - 135/135) = 0
    expect(r.score).toBe(1000);
  });

  it("100% зөв, тэн даруй дуусгасан (elapsed=0) → бүтэн бонус", () => {
    const r = computeCrosswordScore({ correctLettersCount: 30, totalLettersCount: 30, wordCount: 5, elapsedSeconds: 0 });
    expect(r.baseScore).toBe(1000);
    expect(r.timeBonus).toBe(200);
    expect(r.score).toBe(1200);
  });

  it("100% зөв, par-ийн хагас хугацаанд дуусгасан → хагас бонус", () => {
    const r = computeCrosswordScore({ correctLettersCount: 30, totalLettersCount: 30, wordCount: 5, elapsedSeconds: 67.5 });
    expect(r.timeBonus).toBe(100);
    expect(r.score).toBe(1100);
  });

  it("100% зөв, par-ийн ~20%-д дуусгасан (хурдан, мэдлэгтэй) → бонус ~160 (200-д ойртоно ч бүтэн биш)", () => {
    const r = computeCrosswordScore({ correctLettersCount: 30, totalLettersCount: 30, wordCount: 5, elapsedSeconds: 27 }); // 135*0.2
    expect(r.timeBonus).toBe(160);
    expect(r.score).toBe(1160);
  });

  it("50% зөв, хурдан дуусгасан → суурь оноо хагасаар буурна, бонус хэвээр", () => {
    const r = computeCrosswordScore({ correctLettersCount: 15, totalLettersCount: 30, wordCount: 5, elapsedSeconds: 0 });
    expect(r.baseScore).toBe(500);
    expect(r.timeBonus).toBe(200);
    expect(r.score).toBe(700);
  });

  it("par-аас удаан бол timeBonus 0 (сөрөг оноогүй)", () => {
    const r = computeCrosswordScore({ correctLettersCount: 30, totalLettersCount: 30, wordCount: 5, elapsedSeconds: 500 });
    expect(r.timeBonus).toBe(0);
    expect(r.score).toBe(1000);
  });

  it("0% зөв → оноо 0 (хугацаанаас үл хамааран)", () => {
    const r = computeCrosswordScore({ correctLettersCount: 0, totalLettersCount: 30, wordCount: 5, elapsedSeconds: 0 });
    expect(r.score).toBe(0);
  });

  it("totalLettersCount=0 edge case → бүгд 0, division-by-zero байхгүй", () => {
    const r = computeCrosswordScore({ correctLettersCount: 0, totalLettersCount: 0, wordCount: 0, elapsedSeconds: 10 });
    expect(r).toEqual({ score: 0, baseScore: 0, timeBonus: 0, parSeconds: 0 });
  });

  it("1 үгтэй богино кроссворд (жишээ 4 үсэг) — par зөв тооцогдоно", () => {
    // parSeconds = 4*2 + 1*15 = 23
    const r = computeCrosswordScore({ correctLettersCount: 4, totalLettersCount: 4, wordCount: 1, elapsedSeconds: 0 });
    expect(r.parSeconds).toBe(23);
    expect(r.score).toBe(1200);
  });
});
