/**
 * THEME_TOKENS §4: hardcoded colors (Tailwind palette classes, white/black, "#hex") may only go DOWN.
 * Per-file counts live in tests/unit/theme-baseline.json. After replacing colors with tokens, shrink it:
 *   UPDATE_THEME_BASELINE=1 npx vitest run tests/unit/theme-guard.test.ts
 * Files in ALLOW intentionally use fixed colors (THEME_TOKENS §3) and are not counted.
 */
import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const BASELINE = "tests/unit/theme-baseline.json";

const ALLOW = [
  /quiz\/attempts\/\[id\]\/_components\/CertificateButton\.tsx$/, // canvas/PDF certificate
  /quiz\/live\/\[sessionId\]\/_components\//, // live quiz dark "stage", identical in both modes
  /feed\/_components\/MediaViewer\.tsx$/, // full-screen media viewer (always dark)
  /lib\/emoji-categories\.ts$/,
  /lib\/badges\/.*(color|preset|seed)/i, // badge color presets (data)
  /\.test\.tsx?$/,
];

const PALETTE =
  /(?<![\w-])(?:bg|text|border|ring|fill|stroke|from|to|via|divide|outline|accent|decoration|placeholder)-(?:red|rose|amber|orange|yellow|green|emerald|teal|lime|blue|sky|cyan|indigo|violet|purple|fuchsia|pink|slate|gray|zinc|neutral|stone)-\d{2,3}(?![\w-])/g;
const MONO = /(?<![\w-])(?:bg|text|border)-(?:white|black)(?![\w-])/g;
const HEX = /["'`]#[0-9a-fA-F]{3}(?:[0-9a-fA-F]{3})?(?:[0-9a-fA-F]{2})?["'`]/g;

function scan(): Record<string, number> {
  const out: Record<string, number> = {};
  (function walk(d: string) {
    for (const e of fs.readdirSync(d, { withFileTypes: true })) {
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p);
      else if (/\.tsx?$/.test(e.name)) {
        const f = p.split(path.sep).join("/");
        if (ALLOW.some((r) => r.test(f))) continue;
        let n = 0;
        for (const line of fs.readFileSync(p, "utf8").split(/\r?\n/)) {
          if (/^\s*(\/\/|\*)/.test(line)) continue;
          n += (line.match(PALETTE)?.length ?? 0) + (line.match(MONO)?.length ?? 0) + (line.match(HEX)?.length ?? 0);
        }
        if (n) out[f] = n;
      }
    }
  })("src");
  return out;
}

describe("theme guard — hardcoded colors only decrease", () => {
  const current = scan();

  if (process.env.UPDATE_THEME_BASELINE) {
    const sorted = Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
    fs.writeFileSync(BASELINE, JSON.stringify(sorted, null, 2) + "\n");
  }

  const baseline: Record<string, number> = JSON.parse(fs.readFileSync(BASELINE, "utf8"));

  it("no file has more hardcoded colors than its baseline", () => {
    const grew = Object.entries(current)
      .filter(([f, n]) => n > (baseline[f] ?? 0))
      .map(([f, n]) => `${f}: ${baseline[f] ?? 0} → ${n} (use theme tokens, THEME_TOKENS.md §4)`);
    expect(grew).toEqual([]);
  });
});
