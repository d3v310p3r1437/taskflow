/**
 * PHASE6: every merged page's old URL permanently redirects to its new home (notification links in the DB
 * and bookmarks keep working). Source of truth: src/lib/navigation/redirects.ts.
 */
import { expect, test } from "@playwright/test";
import { NAV_REDIRECTS } from "../../../src/lib/navigation/redirects";
import { asUser } from "./fixtures";

test("old URLs redirect to the merged pages", async ({ browser }) => {
  test.setTimeout(5 * 60_000);
  const ctx = await asUser(browser, "admin.a");
  const page = await ctx.newPage();
  const wrong: string[] = [];
  for (const r of NAV_REDIRECTS) {
    await page.goto(r.source, { waitUntil: "load" });
    const url = new URL(page.url());
    const want = new URL(r.destination, url.origin);
    const tabOk = !want.searchParams.get("tab") || url.searchParams.get("tab") === want.searchParams.get("tab");
    if (url.pathname !== want.pathname || !tabOk) wrong.push(`${r.source} → ${url.pathname}${url.search} (want ${r.destination})`);
  }
  await ctx.close();
  expect(wrong).toEqual([]);
});
