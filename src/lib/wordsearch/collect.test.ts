import { describe, it, expect } from "vitest";
import { validateCollectedWords, suggestGridSize, groupSubmissions, rosterStatus, compareRoster, remindEligible, remindCoolingDown } from "./collect";

describe("validateCollectedWords (RM-10)", () => {
  it("accepts 3–5 valid words and normalizes them", () => {
    const res = validateCollectedWords(["нар", " Сар ", "одон"], "mn");
    expect(res).toEqual({
      ok: true,
      words: [
        { raw: "нар", normalized: "НАР" },
        { raw: "Сар", normalized: "САР" },
        { raw: "одон", normalized: "ОДОН" },
      ],
    });
  });

  it("ignores blank entries when counting", () => {
    expect(validateCollectedWords(["sun", "", "moon", "  "], "en").ok).toBe(false);
    expect(validateCollectedWords(["sun", "", "moon", "star"], "en").ok).toBe(true);
  });

  it("rejects fewer than 3 or more than 5 words", () => {
    expect(validateCollectedWords(["sun", "moon"], "en")).toMatchObject({ ok: false, error: expect.stringContaining("3") });
    expect(validateCollectedWords(["sun", "moon", "star", "sky", "cloud", "rain"], "en"))
      .toMatchObject({ ok: false, error: expect.stringContaining("5") });
  });

  it("rejects the wrong alphabet, short and long words, with the word's index", () => {
    expect(validateCollectedWords(["sun", "moon", "нар"], "en")).toMatchObject({ ok: false, index: 2 });
    expect(validateCollectedWords(["sun", "at", "moon"], "en")).toMatchObject({ ok: false, index: 1 });
    expect(validateCollectedWords(["sun", "moon", "a".repeat(16)], "en")).toMatchObject({ ok: false, index: 2 });
  });

  it("rejects the same word twice, compared after normalizing", () => {
    expect(validateCollectedWords(["Sun", "moon", "SUN"], "en")).toMatchObject({ ok: false, index: 2 });
  });
});

describe("suggestGridSize (RM-10)", () => {
  it("fits the longest word", () => {
    expect(suggestGridSize(["ABCDEFGHIJKL", "ABC", "ABC"])).toEqual({ rows: 12, cols: 12 });
  });

  it("grows with the total letters at ~75% density", () => {
    // 20 words × 6 letters = 120 letters → sqrt(160) ≈ 12.6 → 13
    expect(suggestGridSize(Array.from({ length: 20 }, () => "ABCDEF"))).toEqual({ rows: 13, cols: 13 });
  });

  it("stays within 5–30", () => {
    expect(suggestGridSize(["ABC", "ABD", "ABE"])).toEqual({ rows: 5, cols: 5 });
    expect(suggestGridSize([])).toEqual({ rows: 5, cols: 5 });
    expect(suggestGridSize(Array.from({ length: 200 }, () => "ABCDEFGHIJ"))).toEqual({ rows: 30, cols: 30 });
  });
});

describe("groupSubmissions (RM-10)", () => {
  it("merges the same word from several people and sorts by count", () => {
    const groups = groupSubmissions([
      { wordNormalized: "SUN", word: "sun", status: "pending", userName: "A" },
      { wordNormalized: "MOON", word: "moon", status: "approved", userName: "A" },
      { wordNormalized: "SUN", word: "Sun", status: "pending", userName: "B" },
    ]);
    expect(groups).toEqual([
      { wordNormalized: "SUN", word: "sun", count: 2, status: "pending", authors: ["A", "B"] },
      { wordNormalized: "MOON", word: "moon", count: 1, status: "approved", authors: ["A"] },
    ]);
  });

  it("shows a word with mixed decisions as pending", () => {
    const [g] = groupSubmissions([
      { wordNormalized: "SUN", word: "sun", status: "approved", userName: "A" },
      { wordNormalized: "SUN", word: "sun", status: "pending", userName: "B" },
    ]);
    expect(g.status).toBe("pending");
  });
});

describe("validateCollectedWords limits (RM-10b)", () => {
  it("uses the puzzle's own min/max", () => {
    const lim = { min: 2, max: 2 };
    expect(validateCollectedWords(["sun"], "en", lim)).toMatchObject({ ok: false, error: expect.stringContaining("2") });
    expect(validateCollectedWords(["sun", "moon"], "en", lim).ok).toBe(true);
    expect(validateCollectedWords(["sun", "moon", "star"], "en", lim)).toMatchObject({ ok: false, error: expect.stringContaining("ихдээ 2") });
  });
  it("accepts up to 10 words when allowed", () => {
    const ten = ["one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
    expect(validateCollectedWords(ten, "en", { min: 1, max: 10 }).ok).toBe(true);
    expect(validateCollectedWords(ten, "en").ok).toBe(false);
  });
});

describe("rosterStatus (collect roster)", () => {
  it("classifies by the minimum word count", () => {
    expect(rosterStatus(0, 3)).toBe("none");
    expect(rosterStatus(2, 3)).toBe("partial");
    expect(rosterStatus(3, 3)).toBe("done");
    expect(rosterStatus(5, 3)).toBe("done");
  });
});

describe("collect roster order + per-person reminder", () => {
  it("orders done → partial → none, by name within a group", () => {
    const rows = [
      { status: "none" as const, name: "Б" }, { status: "done" as const, name: "Я" },
      { status: "partial" as const, name: "А" }, { status: "done" as const, name: "В" },
    ];
    expect(rows.sort(compareRoster).map((r) => `${r.status}:${r.name}`)).toEqual(["done:В", "done:Я", "partial:А", "none:Б"]);
  });

  it("skips done / inactive / the sender / anyone reminded within the cooldown", () => {
    const now = Date.parse("2026-12-16T10:00:00Z");
    const entries = [
      { userId: "a", status: "none" as const, isActive: true },
      { userId: "b", status: "partial" as const, isActive: true },
      { userId: "c", status: "done" as const, isActive: true },
      { userId: "d", status: "none" as const, isActive: false },
      { userId: "me", status: "none" as const, isActive: true },
      { userId: "e", status: "none" as const, isActive: true },
    ];
    const last = new Map([
      ["b", new Date(now - 9 * 60_000)],  // still cooling down
      ["e", new Date(now - 11 * 60_000)], // cooled down
    ]);
    expect(remindEligible(entries, last, "me", now)).toEqual(["a", "e"]);
    expect(remindCoolingDown(null, now)).toBe(false);
  });
});
