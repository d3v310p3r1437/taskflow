import { describe, it, expect } from "vitest";
import { resolveTier, decideBadge, checkTierThresholds } from "./tier-decision";

const tiers = [{ tierLevel: 1, threshold: 1 }, { tierLevel: 2, threshold: 5 }, { tierLevel: 3, threshold: 10 }];

describe("resolveTier", () => {
  it("босго хүрээгүй → 0", () => expect(resolveTier(tiers, 0)).toBe(0));
  it("яг босго дээр → тэр tier", () => { expect(resolveTier(tiers, 5)).toBe(2); expect(resolveTier(tiers, 9.9)).toBe(2); });
  it("дээд tier", () => expect(resolveTier(tiers, 999)).toBe(3));
});

describe("decideBadge (Q-18)", () => {
  it("Q-18: утга null → олгохгүй (fail-safe)", () => expect(decideBadge(tiers, null, undefined)).toEqual({ kind: "skip" }));
  it("шинэ, tier 0 → алгасна", () => expect(decideBadge(tiers, 0, undefined)).toEqual({ kind: "skip" }));
  it("шинэ → history 0..tier", () => {
    expect(decideBadge(tiers, 6, undefined)).toEqual({ kind: "new", tier: 2, historyFrom: 0, historyTo: 2 });
  });
  it("Q-18: tier буурахгүй (утга буурсан ч)", () => {
    const d = decideBadge(tiers, 1, { tierLevel: 3, currentValue: 10 });
    expect(d).toMatchObject({ kind: "update", finalTier: 3, changed: true, historyFrom: null });
  });
  it("tier өснө → history дараагийн түвшнүүд", () => {
    expect(decideBadge(tiers, 10, { tierLevel: 1, currentValue: 1 })).toMatchObject({ finalTier: 3, historyFrom: 1, historyTo: 3 });
  });
  it("өөрчлөлтгүй → changed=false", () => {
    expect(decideBadge(tiers, 5, { tierLevel: 2, currentValue: 5 })).toMatchObject({ changed: false });
  });
  it("BADGE-001 · босго 0 tier бүх ажилтанд олгогдохгүй байх ёстой (босго ≥1)", () => {
    expect(decideBadge([{ tierLevel: 1, threshold: 0 }], 0, undefined)).toEqual({ kind: "skip" });
    expect(decideBadge([{ tierLevel: 1, threshold: 0 }], 5, undefined)).toEqual({ kind: "skip" });
  });
  it("BADGE-001 · босго ≥1, түвшин өсөх тусам өснө", () => {
    expect(checkTierThresholds([{ tierLevel: 1, threshold: 1 }, { tierLevel: 2, threshold: 3 }])).toBeNull();
    expect(checkTierThresholds([{ tierLevel: 1, threshold: 0 }])).toMatch(/багагүй/);
    expect(checkTierThresholds([{ tierLevel: 2, threshold: 3 }, { tierLevel: 1, threshold: 3 }])).toMatch(/их байх/);
  });
});
