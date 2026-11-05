/** One-off probe: what does a given user actually see at given URLs? (audit evidence) */
import { test } from "@playwright/test";
import fs from "node:fs";
import { login } from "../helpers";

const CASES = (process.env.PROBE ?? "").split(";").filter(Boolean); // "email|/path"

test("probe", async ({ browser }) => {
  const out: unknown[] = [];
  for (const c of CASES) {
    const [email, url] = c.split("|");
    if (out.length) await new Promise((r) => setTimeout(r, 12_000)); // auth rate limit
    const ctx = await login(browser, email);
    const page = await ctx.newPage();
    const res = await page.goto(url, { waitUntil: "load" });
    await page.waitForTimeout(800);
    const text = (await page.locator("body").innerText({ timeout: 5000 }).catch(() => "")).replace(/\s+/g, " ").slice(0, 3000);
    out.push({ email, url, status: res?.status(), final: new URL(page.url()).pathname, text });
    await ctx.close();
  }
  fs.writeFileSync("docs/improvement/audit/probe.json", JSON.stringify(out, null, 2));
});
