import { describe, it, expect } from "vitest";
import { calcAssignmentScore } from "./meeting-utils";

// ── calcAssignmentScore ──────────────────────────────────────────────────────
// Дүрэм: үнэлэгдээгүй (null score) = 0 гэж тооцно; бүх target-ийн дундаж; бүхэл тоо руу дугуйлна.

describe("calcAssignmentScore", () => {
  it("хоосон жагсаалт → null", () => {
    expect(calcAssignmentScore([])).toBeNull();
  });

  it("нэг target, үнэлэгдсэн", () => {
    expect(calcAssignmentScore([{ score: 80 }])).toBe(80);
  });

  it("нэг target, үнэлэгдээгүй (null) → 0", () => {
    expect(calcAssignmentScore([{ score: null }])).toBe(0);
  });

  it("бүх target үнэлэгдээгүй → 0", () => {
    expect(calcAssignmentScore([{ score: null }, { score: null }, { score: null }])).toBe(0);
  });

  it("холимог: null болон тоон утга — null = 0 гэж тооцно", () => {
    // (0 + 90) / 2 = 45
    expect(calcAssignmentScore([{ score: null }, { score: 90 }])).toBe(45);
  });

  it("олон target, яг дундаж", () => {
    // (80 + 90 + 100) / 3 = 90
    expect(calcAssignmentScore([{ score: 80 }, { score: 90 }, { score: 100 }])).toBe(90);
  });

  it("дугуйлалт: 0.5-аас дээш → дээш дугуйлна", () => {
    // (70 + 75) / 2 = 72.5 → 73
    expect(calcAssignmentScore([{ score: 70 }, { score: 75 }])).toBe(73);
  });

  it("дугуйлалт: 0.5-аас доош → доош дугуйлна", () => {
    // (70 + 71) / 2 = 70.5 → 71 (Math.round ties up)
    expect(calcAssignmentScore([{ score: 70 }, { score: 71 }])).toBe(71);
  });

  it("хамгийн дээд 100 оноо", () => {
    expect(calcAssignmentScore([{ score: 100 }, { score: 100 }])).toBe(100);
  });

  it("хамгийн доод 0 оноо", () => {
    expect(calcAssignmentScore([{ score: 0 }])).toBe(0);
  });
});
