/**
 * 9.2: accessibility regression guard (axe-core, WCAG 2.1 A/AA) on key pages and the forms fixed in
 * phase 9, light + dark (dark = in-app dark while the OS prefers light).
 * - Name/label rules (critical/serious, not colour): 0 violations.
 * - color-contrast: per-page node count may only go DOWN against `a11y-baseline.json`
 *   (same convention as the theme guard). After an intended improvement lower the baseline:
 *     A11Y_UPDATE_BASELINE=1 npm run test:e2e -- a11y
 */
import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { asUser } from "./fixtures";

const PAGES = [
  "/dashboard", "/hr", "/hr/new", "/users", "/users/new", "/units/new", "/tasks", "/tasks/new",
  "/leave", "/meetings", "/requests", "/audit-logs", "/announcements/new", "/quiz/bank",
  "/quiz/manage/new", "/surveys/manage/new", "/kpi", "/my-schedule", "/letters/new", "/settings/vision",
];
const THEMES = ["light", "dark"] as const;
const BASELINE = path.join(__dirname, "a11y-baseline.json");
const NAME_RULES = new Set([
  "label", "select-name", "button-name", "link-name", "aria-input-field-name",
  "label-content-name-mismatch", "scrollable-region-focusable", "image-alt", "input-button-name",
]);

type Baseline = Record<string, number>; // `${theme} ${route}` → color-contrast nodes

test("a11y guard: no unnamed controls; colour contrast does not regress", async ({ browser }) => {
  test.setTimeout(15 * 60_000);
  const baseline: Baseline = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, "utf8")) : {};
  const current: Baseline = {};
  const named: string[] = [];
  const worse: string[] = [];

  for (const theme of THEMES) {
    const ctx = await asUser(browser, "admin.a");
    const page = await ctx.newPage();
    await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
    await page.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
    for (const route of PAGES) {
      await page.goto(route, { waitUntil: "load" });
      await page.waitForTimeout(500);
      const r = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
      const key = `${theme} ${route}`;
      current[key] = 0;
      for (const v of r.violations) {
        if (v.id === "color-contrast") current[key] += v.nodes.length;
        else if (NAME_RULES.has(v.id) || v.impact === "critical") {
          named.push(`${key}: ${v.id} → ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
        }
      }
      if (key in baseline && current[key] > baseline[key]) worse.push(`${key}: color-contrast ${baseline[key]} → ${current[key]}`);
    }
    await ctx.close();
  }

  if (process.env.A11Y_UPDATE_BASELINE === "1") {
    fs.writeFileSync(BASELINE, JSON.stringify(current, null, 2) + "\n");
  }
  expect(named, "unnamed / unlabelled controls").toEqual([]);
  expect(worse, "colour-contrast regressions (lower or keep the baseline)").toEqual([]);
  // a page without a baseline entry must be added with A11Y_UPDATE_BASELINE=1
  expect(Object.keys(current).filter((k) => !(k in baseline) && process.env.A11Y_UPDATE_BASELINE !== "1")).toEqual([]);
});
