/**
 * THEME_TOKENS §2: every status/chart token pair must meet WCAG contrast in BOTH modes.
 * Parses src/app/globals.css directly, so changing a token value re-runs the check.
 */
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { contrastRatio, parseHslTriplet } from "@/lib/theme/contrast";

const css = fs.readFileSync("src/app/globals.css", "utf8");

function block(selector: ":root" | ".dark"): Record<string, string> {
  const start = css.search(selector === ":root" ? /^:root \{/m : /^\.dark \{/m);
  if (start < 0) throw new Error(`${selector} block not found`);
  const body = css.slice(start, css.indexOf("\n}", start));
  const vars: Record<string, string> = {};
  for (const m of body.matchAll(/--([\w-]+):\s*([^;]+);/g)) vars[m[1]] = m[2].trim();
  return vars;
}

const MODES = { light: block(":root"), dark: block(".dark") } as const;
const STATUSES = ["success", "warning", "danger", "info"] as const;

function ratio(vars: Record<string, string>, a: string, b: string) {
  return contrastRatio(parseHslTriplet(vars[a]), parseHslTriplet(vars[b]));
}

describe.each(Object.entries(MODES))("theme tokens — %s", (_mode, vars) => {
  it.each(STATUSES)("%s: emphasis text ≥4.5:1 on background, card and subtle", (s) => {
    for (const bg of ["background", "card", `${s}-subtle`]) {
      expect(ratio(vars, `${s}-emphasis`, bg), `${s}-emphasis on ${bg}`).toBeGreaterThanOrEqual(4.5);
    }
  });

  it.each(STATUSES)("%s: foreground ≥4.5:1 on fill, fill ≥3:1 on background, ≥4.5:1 on card", (s) => {
    expect(ratio(vars, `${s}-foreground`, s)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(vars, s, "background")).toBeGreaterThanOrEqual(3);
    expect(ratio(vars, s, "card"), "fill is also used as text").toBeGreaterThanOrEqual(4.5);
    expect(ratio(vars, s, `${s}-subtle`), "fill as text on subtle").toBeGreaterThanOrEqual(4.5);
  });

  it("destructive: white label ≥4.5:1 on the button fill, fill ≥3:1 on background (RM-19)", () => {
    expect(ratio(vars, "destructive-foreground", "destructive")).toBeGreaterThanOrEqual(4.5);
    expect(ratio(vars, "destructive", "background")).toBeGreaterThanOrEqual(3);
  });

  it("chart colors stay distinguishable from the status fills (no categorical/status collision)", () => {
    const hsl = (k: string) => vars[k].split(/\s+/).map((x) => parseFloat(x));
    for (let i = 1; i <= 8; i++) {
      const [ch, , cl] = hsl(`chart-${i}`);
      for (const st of STATUSES) {
        const [sh, , sl] = hsl(st);
        const dh = Math.min(Math.abs(ch - sh), 360 - Math.abs(ch - sh));
        expect(dh >= 12 || Math.abs(cl - sl) >= 10, `chart-${i} vs ${st}: ΔH=${dh} ΔL=${Math.abs(cl - sl)}`).toBe(true);
      }
    }
  });

  it("chart palette ≥3:1 on card", () => {
    for (let i = 1; i <= 8; i++) {
      expect(ratio(vars, `chart-${i}`, "card"), `chart-${i}`).toBeGreaterThanOrEqual(3);
    }
  });
});

describe("print stylesheet", () => {
  it("dark mode prints with the light tokens", () => {
    const at = css.indexOf("@media print");
    const printDark = css.slice(css.indexOf(".dark {", at), css.indexOf("}", css.indexOf(".dark {", at)));
    const declared = (block: string) =>
      Object.fromEntries([...block.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
    expect(declared(printDark)).toEqual(MODES.light);
  });
});
