/**
 * Light/dark visual regression of key pages (desktop 1440 / mobile 390), as org-admin of org A.
 * "dark" = in-app theme dark while the OS prefers light (the real toggle scenario, see UI-005).
 * Snapshots are committed for win32 only (D-13); other platforms skip until their own are generated.
 * Update after an intended UI change:  npm run test:e2e -- visual --update-snapshots
 */
import { expect, test } from "@playwright/test";
import { FIXED_NOW } from "../helpers";
import { asUser } from "./fixtures";

const PAGES = [
  "/dashboard", "/hr", "/users", "/units", "/meetings", "/evaluations", "/kpi", "/leave",
  "/work-schedule", "/quiz", "/surveys", "/announcements", "/okr", "/settings",
];
// /feed is excluded: its auto-post column filters by the server's CURRENT_DATE (last 7 days), which
// the browser clock cannot freeze, so the page changes day to day.
const SIZES = [{ w: 1440, h: 900 }, { w: 390, h: 844 }];
const THEMES = ["light", "dark"] as const;

test.skip(process.platform !== "win32", "visual snapshots exist for win32 only (D-13)");

const slug = (r: string) => r.replace(/^\//, "").replace(/\//g, "_") || "root";

for (const theme of THEMES) {
  for (const size of SIZES) {
    test(`visual ${theme}-${size.w}`, async ({ browser }) => {
      test.setTimeout(10 * 60_000);
      const ctx = await asUser(browser, "admin.a");
      const page = await ctx.newPage();
      await page.setViewportSize({ width: size.w, height: size.h });
      await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
      await page.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
      await page.clock.setFixedTime(FIXED_NOW);

      const shoot = async (name: string) => {
        await page.addStyleTag({
          content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}",
        }).catch(() => {});
        // Client-loaded data (e.g. the schedule matrix via a server action) must settle first — a fixed
        // wait alone was too short on a busy machine. SSE routes never go idle, hence the cap.
        await page.waitForLoadState("networkidle", { timeout: 10_000 }).catch(() => {});
        await page.waitForTimeout(800);
        await expect.soft(page).toHaveScreenshot(`${theme}-${size.w}-${name}.png`, {
          fullPage: true,
          animations: "disabled",
          maxDiffPixelRatio: 0.02,
          timeout: 20_000,
          // Volatile content: timestamps, avatars, relative dates, live counters.
          mask: [
            page.locator("time"),
            page.locator("img[src*='/uploads/']"),
            page.locator("[data-volatile]"),
          ],
        });
      };

      for (const route of PAGES) {
        await page.goto(route, { waitUntil: "load" });
        await shoot(slug(route));
      }
      await ctx.close();

      // Public login page, signed out.
      const anon = await browser.newContext({ viewport: { width: size.w, height: size.h }, colorScheme: "light" });
      const p = await anon.newPage();
      await p.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
      await p.goto("/login", { waitUntil: "load" });
      await p.waitForTimeout(500);
      await expect.soft(p).toHaveScreenshot(`${theme}-${size.w}-login.png`, { fullPage: true, animations: "disabled", maxDiffPixelRatio: 0.02 });
      await anon.close();
    });
  }
}
