/**
 * Audit 1.В — role access matrix + cross-org isolation (page level).
 * For each seeded role in org A, open every resolvable page and record HTTP status + final URL.
 * Then, as org B users, open org A's id-based pages: anything that renders 200 at the same URL
 * (not /forbidden, /login, 404) is a potential cross-tenant leak and is flagged.
 * Output: docs/improvement/audit/access-matrix.json
 */
import { test, type Browser } from "@playwright/test";
import fs from "node:fs";
import { login, pageRoutes, resolveDynamic } from "../helpers";

const OUT = "docs/improvement/audit";
const ROLES_A = ["admin", "hr", "manager", "emp1", "quiz", "former"];
const ROLES_B = ["admin", "hr", "emp1"];

type Hit = { status: number | null; final: string; notFound: boolean; forbidden: boolean; noRole?: boolean; serverError?: boolean; error?: string };
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function visitAll(browser: Browser, email: string, routes: string[]) {
  const out: Record<string, Hit> = {};
  await sleep(12_000); // Better-Auth sign-in rate limit
  let ctx;
  try { ctx = await login(browser, email); } catch (e) {
    for (const r of routes) out[r] = { status: null, final: "", notFound: false, forbidden: false, error: "login failed: " + (e as Error).message.split("\n")[0] };
    return out;
  }
  const page = await ctx.newPage();
  page.setDefaultNavigationTimeout(30_000);
  for (const r of routes) {
    try {
      const res = await page.goto(r, { waitUntil: "load" });
      const final = new URL(page.url()).pathname;
      const body = await page.locator("body").innerText({ timeout: 5000 }).catch(() => "");
      out[r] = {
        status: res?.status() ?? null, final,
        notFound: res?.status() === 404 || /404|олдсонгүй/i.test(body.slice(0, 400)),
        forbidden: final.startsWith("/forbidden") || /Хандах эрхгүй/.test(body.slice(0, 2000)),
        noRole: /Дүр эрх оноогоогүй/.test(body.slice(0, 2000)),
        serverError: (res?.status() ?? 0) >= 500,
      };
    } catch (e) {
      out[r] = { status: null, final: "", notFound: false, forbidden: false, error: (e as Error).message.split("\n")[0] };
    }
  }
  await ctx.close();
  return out;
}

test("role access matrix + cross-org isolation", async ({ browser }) => {
  test.setTimeout(60 * 60_000);
  const { resolved, skipped } = await resolveDynamic(pageRoutes());
  const routes = resolved.filter((r) => r !== "/login");
  const matrix: Record<string, Record<string, Hit>> = {};
  for (const role of ROLES_A) matrix[`${role}.a`] = await visitAll(browser, `${role}.a@test.local`, routes);

  // Cross-org: org B users open org A id-based URLs
  const idRoutes = routes.filter((r) => /[0-9a-f]{8}-[0-9a-f]{4}-/.test(r));
  const cross: Record<string, Record<string, Hit>> = {};
  for (const role of ROLES_B) cross[`${role}.b`] = await visitAll(browser, `${role}.b@test.local`, idRoutes);
  const leaks = Object.entries(cross).flatMap(([u, hits]) =>
    Object.entries(hits).filter(([r, h]) => h.status === 200 && h.final === r && !h.notFound && !h.forbidden && !h.noRole).map(([r]) => ({ user: u, route: r })));

  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(`${OUT}/access-matrix.json`, JSON.stringify({ generatedAt: new Date().toISOString(), skipped, matrix, cross, leaks }, null, 2));
});
