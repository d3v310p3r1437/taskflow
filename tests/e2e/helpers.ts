import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import postgres from "postgres";
import type { Browser, BrowserContext, Page } from "@playwright/test";

export const TEST_PASSWORD = "Test1234!"; // mirrors scripts/seed-test.ts
export const FIXED_NOW = new Date("2026-11-05T10:00:00+08:00");

/**
 * Pages under a loading.tsx boundary (RM-15) stream: React parks the finished page in a hidden
 * `<div hidden id="S:…">` outside <main> and reveals it up to ~300ms after "load" (React 19 throttles
 * reveals; measured ~150–450ms on /hr). Meanwhile every text is in the DOM twice, so a locator right
 * after `goto` hit strict-mode violations on CI. Every page of a context made here waits — after
 * goto/reload — until those segments are swapped in (bounded at 5s, never fails a test by itself).
 */
const SETTLED = Symbol("settled");
export function settleStreamedSegments(page: Page): Page {
  const p = page as Page & { [SETTLED]?: true };
  if (p[SETTLED]) return page;
  p[SETTLED] = true;
  const settle = () =>
    page.waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'), undefined, { timeout: 5_000 }).catch(() => {});
  const goto = page.goto.bind(page);
  page.goto = async (...args: Parameters<Page["goto"]>) => { const res = await goto(...args); await settle(); return res; };
  const reload = page.reload.bind(page);
  page.reload = async (...args: Parameters<Page["reload"]>) => { const res = await reload(...args); await settle(); return res; };
  return page;
}

/** Apply settleStreamedSegments to every page the context opens. */
export function settleContext(ctx: BrowserContext): BrowserContext {
  const newPage = ctx.newPage.bind(ctx);
  ctx.newPage = async () => settleStreamedSegments(await newPage());
  ctx.on("page", (p) => { settleStreamedSegments(p); }); // popups / window.open
  return ctx;
}

/** Every page route from the filesystem; route groups stripped. */
export function pageRoutes(): string[] {
  const root = path.resolve("src/app");
  const out: string[] = [];
  const walk = (dir: string) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.name === "page.tsx") {
        const rel = path.relative(root, dir).split(path.sep).filter((s) => !/^\(.*\)$/.test(s)).join("/");
        out.push("/" + rel);
      }
    }
  };
  walk(root);
  return [...new Set(out)].sort();
}

/** Resolve dynamic segments for routes whose ids exist in the seeded org A. */
export async function resolveDynamic(routes: string[]): Promise<{ resolved: string[]; skipped: string[] }> {
  const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
  try {
    const [org] = await sql`select id from organizations where slug = 'taskflow-demo'`;
    const one = async (q: Promise<{ id: string }[]>) => (await q)[0]?.id as string | undefined;
    const ids: Record<string, string | undefined> = {
      "/announcements/[id]": await one(sql`select id from announcements where organization_id=${org.id} order by title limit 1`),
      "/hr/[id]": await one(sql`select id from users where email='emp3.a@test.local'`), // route takes users.id
      "/meetings/[id]": await one(sql`select id from meetings where organization_id=${org.id} order by title limit 1`),
      "/organizations/[id]": org.id,
      "/positions/[id]": await one(sql`select id from positions where organization_id=${org.id} and name like 'Тест%' order by name limit 1`),
      "/roles/[id]": await one(sql`select id from roles where organization_id=${org.id} and name='org-admin'`),
      "/tasks/[id]": await one(sql`select id from tasks where organization_id=${org.id} and title like 'Тест:%' order by title limit 1`),
      "/units/[id]": await one(sql`select id from org_units where organization_id=${org.id} and code='TA-D1'`),
      "/units/types/[id]": await one(sql`select id from unit_types where organization_id=${org.id} order by order_index limit 1`),
      "/users/[id]": await one(sql`select id from users where email='emp3.a@test.local'`),
    };
    const resolved: string[] = [];
    const skipped: string[] = [];
    for (const r of routes) {
      if (!r.includes("[")) { resolved.push(r); continue; }
      const key = Object.keys(ids).find((k) => r === k || r.startsWith(k + "/"));
      const id = key ? ids[key] : undefined;
      if (key && id && (r.match(/\[/g) ?? []).length === 1) resolved.push(r.replace(/\[[^\]]+\]/, id));
      else skipped.push(r);
    }
    return { resolved, skipped };
  } finally {
    await sql.end();
  }
}

export async function login(browser: Browser, email: string, password: string = TEST_PASSWORD): Promise<BrowserContext> {
  const ctx = settleContext(await browser.newContext({ viewport: { width: 1440, height: 900 } }));
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.fill("#email", email);
  await page.fill("#password", password);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith("/login"), { timeout: 30_000 }), page.click('button[type="submit"]')]);
  await page.close();
  return ctx;
}

/** Stabilize: frozen client clock, no animations/transitions, no caret. */
export async function stabilize(page: Page) {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.addStyleTag({
    content: "*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}",
  }).catch(() => {});
}

export function slug(route: string): string {
  return route === "/" ? "root" : route.replace(/^\//, "").replace(/[\/\[\]]/g, "_").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "id");
}
