/**
 * Baseline screenshots of every resolvable page: desktop 1440 / mobile 390 × light / dark,
 * as org-admin of org A. "dark" = in-app theme dark while the OS prefers light — the
 * real toggle scenario (exposes `dark:` utilities that follow the OS instead of the class).
 * Note: SSE (chat) + polling keep the network busy, so we wait for "load", not "networkidle".
 * Output: docs/improvement/screenshots/baseline/<theme>-<width>/<route>.png + <theme>-<width>.json
 */
import { test, type Browser } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { login, pageRoutes, resolveDynamic, slug, stabilize } from "../helpers";

// SHOTS_OUT lets later phases take a new set without overwriting the phase-0 baseline.
const OUT = process.env.SHOTS_OUT ?? "docs/improvement/screenshots/baseline";
const SIZES = [{ w: 1440, h: 900 }, { w: 390, h: 844 }];
const THEMES = ["light", "dark"] as const;
const PUBLIC = ["/login"];

type Row = { route: string; status: number | null; finalUrl: string; file: string; ms: number; error?: string };

async function capture(browser: Browser, theme: string, size: { w: number; h: number }) {
  const { resolved, skipped } = await resolveDynamic(pageRoutes());
  const dir = path.join(OUT, `${theme}-${size.w}`);
  fs.mkdirSync(dir, { recursive: true });
  const rows: Row[] = [];

  const ctx = await login(browser, "admin.a@test.local");
  const page = await ctx.newPage();
  page.setDefaultNavigationTimeout(30_000);
  await page.setViewportSize({ width: size.w, height: size.h });
  await page.emulateMedia({ colorScheme: "light", reducedMotion: "reduce" });
  await page.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
  await stabilize(page);
  for (const route of resolved.filter((r) => !PUBLIC.includes(r))) {
    const file = path.join(dir, `${slug(route)}.png`);
    const t0 = Date.now();
    let status: number | null = null; let error: string | undefined;
    try {
      const res = await page.goto(route, { waitUntil: "load" });
      status = res?.status() ?? null;
      await page.waitForTimeout(800);
      await page.screenshot({
        path: file, fullPage: true, animations: "disabled", timeout: 20_000,
        mask: [page.locator("time"), page.locator("img[src*='/uploads/avatars']")],
      });
    } catch (e) { error = (e as Error).message.split("\n")[0]; }
    rows.push({ route, status, finalUrl: new URL(page.url()).pathname, file, ms: Date.now() - t0, error });
  }
  await ctx.close();

  const c = await browser.newContext({ viewport: { width: size.w, height: size.h }, colorScheme: "light" });
  const p = await c.newPage();
  await p.addInitScript((t) => { try { localStorage.setItem("theme", t); } catch {} }, theme);
  await stabilize(p);
  for (const route of PUBLIC) {
    const file = path.join(dir, `public_${slug(route)}.png`);
    const t0 = Date.now();
    const res = await p.goto(route, { waitUntil: "load" });
    await p.waitForTimeout(500);
    await p.screenshot({ path: file, fullPage: true, animations: "disabled" });
    rows.push({ route, status: res?.status() ?? null, finalUrl: new URL(p.url()).pathname, file, ms: Date.now() - t0 });
  }
  await c.close();

  fs.writeFileSync(path.join(OUT, `${theme}-${size.w}.json`), JSON.stringify({ skipped, rows }, null, 2));
}

for (const theme of THEMES) {
  for (const size of SIZES) {
    test(`baseline ${theme}-${size.w}`, async ({ browser }) => {
      test.setTimeout(30 * 60_000);
      await capture(browser, theme, size);
    });
  }
}
