/**
 * Audit 1.Д — axe-core (WCAG 2.1 A/AA) on every resolvable page, desktop, light + dark
 * ("dark" = in-app dark theme while OS prefers light, the real toggle case).
 * Output: docs/improvement/audit/a11y-<theme>.json (per page violations) + a11y-summary.json
 */
import { test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import fs from "node:fs";
import { login, pageRoutes, resolveDynamic, stabilize } from "../helpers";

const OUT = "docs/improvement/audit";
// A11Y_SUFFIX keeps earlier baselines (e.g. A11Y_SUFFIX=-before9 → a11y-light-before9.json)
const SUFFIX = process.env.A11Y_SUFFIX ?? "";

for (const theme of ["light", "dark"] as const) {
  test(`axe ${theme}`, async ({ browser }) => {
    test.setTimeout(60 * 60_000);
    const { resolved } = await resolveDynamic(pageRoutes());
    const ctx = await login(browser, "admin.a@test.local");
    const page = await ctx.newPage();
    page.setDefaultNavigationTimeout(30_000);
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
    await stabilize(page);
    const perPage: Record<string, { id: string; impact: string | null; nodes: number; targets: string[] }[] | { error: string }> = {};
    for (const route of resolved.filter((r) => r !== "/login")) {
      try {
        await page.goto(route, { waitUntil: "load" });
        await page.waitForTimeout(600);
        const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
        perPage[route] = r.violations.map((v) => ({
          id: v.id, impact: v.impact ?? null, nodes: v.nodes.length,
          targets: v.nodes.slice(0, 5).map((n) => n.target.join(" ")),
        }));
      } catch (e) { perPage[route] = { error: (e as Error).message.split("\n")[0] }; }
    }
    await ctx.close();
    fs.mkdirSync(OUT, { recursive: true });
    fs.writeFileSync(`${OUT}/a11y-${theme}${SUFFIX}.json`, JSON.stringify(perPage, null, 2));
    const sum: Record<string, { impact: string | null; pages: number; nodes: number }> = {};
    for (const v of Object.values(perPage)) if (Array.isArray(v)) for (const x of v) {
      sum[x.id] ??= { impact: x.impact, pages: 0, nodes: 0 }; sum[x.id].pages++; sum[x.id].nodes += x.nodes;
    }
    const prev = fs.existsSync(`${OUT}/a11y-summary${SUFFIX}.json`) ? JSON.parse(fs.readFileSync(`${OUT}/a11y-summary${SUFFIX}.json`, "utf8")) : {};
    prev[theme] = sum;
    fs.writeFileSync(`${OUT}/a11y-summary${SUFFIX}.json`, JSON.stringify(prev, null, 2));
  });
}
