import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseHslTriplet } from "@/lib/theme/contrast";
import { DARK_BACKGROUND, LIGHT_BACKGROUND, deriveBrandPalette } from "@/lib/theme/brand";

const BRANDS = ["#ffffff", "#000000", "#facc15", "#1e3a8a", "#0ea5e9", "#16a34a", "#dc2626", "#7c3aed", "#f97316"];
const cr = (a: string, b: string) => contrastRatio(parseHslTriplet(a), parseHslTriplet(b));

describe("deriveBrandPalette (THEME_TOKENS §5)", () => {
  it.each(BRANDS)("%s: primary ≥4.5:1 on each mode's background, foreground ≥4.5:1 on primary", (hex) => {
    const p = deriveBrandPalette(hex)!;
    expect(cr(p.light.color, LIGHT_BACKGROUND)).toBeGreaterThanOrEqual(4.5);
    expect(cr(p.dark.color, DARK_BACKGROUND)).toBeGreaterThanOrEqual(4.5);
    expect(cr(p.light.foreground, p.light.color)).toBeGreaterThanOrEqual(4.5);
    expect(cr(p.dark.foreground, p.dark.color)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps an already-readable brand unchanged in light mode", () => {
    expect(deriveBrandPalette("#1e3a8a")!.light.color).toBe("224 64% 33%");
  });

  it("rejects malformed input", () => {
    expect(deriveBrandPalette("blue")).toBeNull();
    expect(deriveBrandPalette(null)).toBeNull();
  });

  it("background constants match globals.css", () => {
    const css = fs.readFileSync("src/app/globals.css", "utf8");
    expect(css).toMatch(new RegExp(`:root \\{[\\s\\S]*?--background:\\s*${LIGHT_BACKGROUND};`));
    expect(css).toMatch(new RegExp(`\\.dark \\{[\\s\\S]*?--background:\\s*${DARK_BACKGROUND};`));
  });
});
