/**
 * Phase 8: DB queries and server requests per page view (production build, org-admin).
 * pg_stat_statements is reset after sign-in; each route is loaded once and the page is left
 * idle for 4 s so prefetches, polling actions and streams are counted too.
 * Output: $QUERIES_OUT (default docs/improvement/phase8/queries.json).
 * Needs the dev DB (`pg_stat_statements` in shared_preload_libraries).
 */
import { test } from "@playwright/test";
import fs from "node:fs";
import { login } from "../helpers";
import { connect } from "../guard/flows/_db";

const PAGES = ["/dashboard", "/hr", "/tasks", "/meetings", "/leave", "/announcements", "/chat", "/feed", "/users", "/audit-logs"];

test("queries per page view", async ({ browser }) => {
  test.setTimeout(300_000);
  const sql = connect();
  const ctx = await login(browser, "admin.a@test.local");
  const out: Record<string, { queries: number; serverRequests: number; prefetches: number }> = {};
  for (const route of PAGES) {
    const page = await ctx.newPage();
    let serverRequests = 0;
    let prefetches = 0;
    page.on("request", (r) => {
      const u = new URL(r.url());
      if (u.port !== "3001" || u.pathname.startsWith("/_next/static") || u.pathname.startsWith("/uploads")) return;
      serverRequests++;
      if (r.headers()["next-router-prefetch"]) prefetches++;
    });
    await sql`select pg_stat_statements_reset()`;
    await page.goto(route, { waitUntil: "load", timeout: 60_000 });
    await page.waitForTimeout(4000);
    const [row] = await sql`
      select coalesce(sum(calls), 0)::int as n from pg_stat_statements
      where query not ilike '%pg_stat_statements%'`;
    out[route] = { queries: row.n as number, serverRequests, prefetches };
    await page.close();
  }
  await sql.end();
  fs.writeFileSync(process.env.QUERIES_OUT ?? "docs/improvement/phase8/queries.json", JSON.stringify(out, null, 2));
});
