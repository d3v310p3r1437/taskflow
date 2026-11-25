/**
 * Baseline page performance (production server, desktop, cold-ish): median of 3 loads.
 * Metrics: TTFB, FCP, LCP, DOMContentLoaded, load, JS/total transfer bytes, request count.
 * Output: docs/improvement/screenshots/baseline/perf.json
 */
import { test } from "@playwright/test";
import fs from "node:fs";
import { login } from "../helpers";

const PAGES = ["/dashboard", "/hr", "/hr/dashboard", "/tasks", "/meetings", "/leave", "/announcements",
  "/evaluations", "/work-schedule", "/feed", "/chat", "/quiz", "/okr", "/kpi", "/users", "/units", "/audit-logs"];
const RUNS = 3;
const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

test("baseline perf", async ({ browser }) => {
  const ctx = await login(browser, "admin.a@test.local");
  const out: Record<string, Record<string, number>> = {};
  for (const route of PAGES) {
    const runs: Record<string, number>[] = [];
    for (let i = 0; i < RUNS; i++) {
      const page = await ctx.newPage();
      await page.addInitScript(() => {
        (window as unknown as { __lcp: number }).__lcp = 0;
        new PerformanceObserver((l) => { for (const e of l.getEntries()) (window as unknown as { __lcp: number }).__lcp = e.startTime; })
          .observe({ type: "largest-contentful-paint", buffered: true });
      });
      await page.goto(route, { waitUntil: "load", timeout: 60_000 });
      await page.waitForTimeout(1500);
      runs.push(await page.evaluate(() => {
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming;
        const fcp = performance.getEntriesByName("first-contentful-paint")[0]?.startTime ?? 0;
        const res = performance.getEntriesByType("resource") as PerformanceResourceTiming[];
        const js = res.filter((r) => r.name.endsWith(".js") || r.initiatorType === "script");
        return {
          ttfb: nav.responseStart, fcp, lcp: (window as unknown as { __lcp: number }).__lcp,
          domContentLoaded: nav.domContentLoadedEventEnd, load: nav.loadEventEnd,
          jsBytes: js.reduce((s, r) => s + (r.transferSize || r.encodedBodySize), 0),
          totalBytes: res.reduce((s, r) => s + (r.transferSize || r.encodedBodySize), 0) + (nav.transferSize || 0),
          requests: res.length + 1,
        };
      }));
      await page.close();
    }
    out[route] = Object.fromEntries(Object.keys(runs[0]).map((k) => [k, Math.round(median(runs.map((r) => r[k])))]));
  }
  await ctx.close();
  fs.mkdirSync("docs/improvement/screenshots/baseline", { recursive: true });
  // PERF_OUT lets later phases measure without overwriting the phase-0 baseline.
  fs.writeFileSync(process.env.PERF_OUT ?? "docs/improvement/screenshots/baseline/perf.json", JSON.stringify(out, null, 2));
});
