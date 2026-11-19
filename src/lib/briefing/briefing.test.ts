import { describe, it, expect } from "vitest";
import { generateDates, calcBriefingStats } from "./report-stats";
import { sanitizeHtml } from "@/lib/sanitize";

describe("танилцуулгын тайлан", () => {
  it("BRIEF-003: generateDates хоёр захыг оролцуулна", () => {
    expect(generateDates("2026-11-01", "2026-11-03")).toEqual(["2026-11-01", "2026-11-02", "2026-11-03"]);
  });
  it("BRIEF-003: хувь = acked/total, today-ийн мэдээлэл", () => {
    const r = calcBriefingStats(["2026-11-01", "2026-11-02"], new Map([["2026-11-02", 5]]), 10, "2026-11-02");
    expect(r.dailyStats.map((s) => s.pct)).toEqual([0, 50]);
    expect(r.todayAcked).toBe(5);
    expect(r.todayPct).toBe(50);
  });
  it("BRIEF-003: ажилтан 0 бол 0%, дундаж 0", () => {
    const r = calcBriefingStats(["2026-11-01"], new Map(), 0, "2026-11-01");
    expect(r.avgPct).toBe(0);
  });
  it("BRIEF-003: өнөөдөр хүрээнд байхгүй бол todayPct null", () => {
    expect(calcBriefingStats(["2026-11-01"], new Map(), 3, "2026-12-01").todayPct).toBeNull();
  });
  it("BRIEF-003: дундаж хувь ирээдүйн өдрийг оролцуулахгүй", () => {
    const acks = new Map([
      ["2026-11-01", 10],
      ["2026-11-02", 10],
    ]);
    const r = calcBriefingStats(["2026-11-01", "2026-11-02", "2026-11-03"], acks, 10, "2026-11-02");
    expect(r.avgPct).toBe(100);
  });
});

describe("танилцуулгын тайлан — ажлын өдөр (BRIEF-003)", () => {
  it("амралтын болон баярын өдрийг дундажид оруулахгүй", () => {
    // 2026-11-06 Fri (5/10), 11-07 Sat, 11-08 Sun, 11-09 Mon holiday, 11-10 Tue (10/10)
    const acks = new Map([["2026-11-06", 5], ["2026-11-10", 10]]);
    const r = calcBriefingStats(["2026-11-06", "2026-11-07", "2026-11-08", "2026-11-09", "2026-11-10"], acks, 10, "2026-11-10", new Set(["2026-11-09"]));
    expect(r.avgPct).toBe(75);
  });
});

describe("HTML sanitizer", () => {
  it("BRIEF-005: script устгана", () => {
    expect(sanitizeHtml("<p>a</p><script>alert(1)</script>")).not.toContain("script");
  });
  it("BRIEF-005: class атрибут зөвшөөрөгдөхгүй (UI давхарлалт)", () => {
    expect(sanitizeHtml('<p class="fixed inset-0">a</p>')).not.toContain("class");
  });
  it("BRIEF-005: зөвшөөрөгдсөн style хэвээр, position хасагдана", () => {
    const out = sanitizeHtml('<p style="color: red; position: fixed; text-align: center">a</p>');
    expect(out).toContain("color: red");
    expect(out).toContain("text-align: center");
    expect(out).not.toContain("position");
  });
  it("DEP-003: on* болон javascript: URL хасагдана", () => {
    const out = sanitizeHtml('<a href="javascript:alert(1)" onclick="x()">a</a><img src=x onerror=alert(1)>');
    expect(out).not.toMatch(/javascript:|onclick|onerror/);
  });
});
