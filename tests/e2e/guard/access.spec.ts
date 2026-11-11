/**
 * Role × page access matrix (org A) and cross-org isolation (org B → org A ids).
 * Expected classes live in access-baseline.json (template routes, so seed ids don't matter).
 * Regenerate after an intended permission change:  UPDATE_ACCESS_BASELINE=1 npm run test:e2e -- access
 */
import fs from "node:fs";
import { expect, test } from "@playwright/test";
import { asUser, classify, readJson, ROLES_A, ROLES_B, routeMap, type AccessClass } from "./fixtures";

const BASELINE = "tests/e2e/guard/access-baseline.json";
const UPDATE = process.env.UPDATE_ACCESS_BASELINE === "1";
type Baseline = Record<string, Record<string, AccessClass>>;

const baseline = readJson<Baseline>(BASELINE, {});
const updated: Baseline = { ...baseline };

test.describe.configure({ mode: "serial" });

for (const role of ROLES_A) {
  const user = `${role}.a`;
  test(`access matrix: ${user}`, async ({ browser }) => {
    test.setTimeout(15 * 60_000);
    const routes = await routeMap();
    const ctx = await asUser(browser, user);
    const page = await ctx.newPage();
    const actual: Record<string, AccessClass> = {};
    for (const [tpl, url] of routes) actual[tpl] = await classify(page, url);
    await ctx.close();

    if (UPDATE) { updated[user] = actual; return; }
    expect(baseline[user], `no baseline for ${user} — run with UPDATE_ACCESS_BASELINE=1`).toBeDefined();
    const diff = Object.keys({ ...actual, ...baseline[user] })
      .filter((r) => actual[r] !== baseline[user][r])
      .map((r) => `${r}: expected ${baseline[user][r] ?? "(none)"}, got ${actual[r] ?? "(none)"}`);
    expect(diff).toEqual([]);
  });
}

for (const role of ROLES_B) {
  const user = `${role}.b`;
  test(`cross-org isolation: ${user} cannot open org A records`, async ({ browser }) => {
    test.setTimeout(10 * 60_000);
    const routes = [...(await routeMap())].filter(([, url]) => /[0-9a-f]{8}-[0-9a-f]{4}-/.test(url));
    expect(routes.length).toBeGreaterThan(5);
    const ctx = await asUser(browser, user);
    const page = await ctx.newPage();
    const leaks: string[] = [];
    for (const [tpl, url] of routes) if ((await classify(page, url)) === "ok") leaks.push(tpl);
    await ctx.close();
    expect(leaks).toEqual([]);
  });
}

test.afterAll(() => {
  if (UPDATE) fs.writeFileSync(BASELINE, JSON.stringify(updated, null, 2) + "\n");
});
