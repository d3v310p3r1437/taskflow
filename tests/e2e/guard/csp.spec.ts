/**
 * 9.1 (D-47): strict CSP with a per-request nonce (src/proxy.ts, src/lib/security/csp.ts).
 * Report-Only by default — the browser still fires `securitypolicyviolation`, so the test proves
 * the policy could be enforced without breaking these pages.
 */
import { expect, test } from "@playwright/test";
import { asUser } from "./fixtures";

// CSP_MODE=enforce sends the strict policy as Content-Security-Policy (the static enforced
// header from next.config is also there, without a nonce) — read whichever carries the nonce.
const cspOf = (h: Record<string, string>) =>
  [h["content-security-policy-report-only"], h["content-security-policy"]].find((v) => v?.includes("nonce-"));
const PAGES = [
  "/dashboard", "/hr", "/hr/dashboard", "/feed", "/chat", "/quiz", "/kpi", "/files", "/leave",
  "/work-schedule", "/settings/vision", "/announcements/new", "/meetings", "/evaluations", "/okr",
];

test("CSP header: per-request nonce, strict-dynamic, no unsafe-inline scripts", async ({ request }) => {
  const a = cspOf((await request.get("/login")).headers());
  const b = cspOf((await request.get("/login")).headers());
  expect(a, "strict CSP header").toBeTruthy();
  const nonceOf = (h: string) => /'nonce-([A-Za-z0-9+/=]+)'/.exec(h)?.[1];
  expect(nonceOf(a!)).toBeTruthy();
  expect(nonceOf(a!)).not.toBe(nonceOf(b!));
  const script = a!.split("; ").find((d) => d.startsWith("script-src"))!;
  expect(script).toContain("'strict-dynamic'");
  expect(script).not.toContain("unsafe-inline");
  expect(a).toContain("report-uri /api/csp-report");
});

test("every <script> in the server HTML carries this response's nonce", async ({ browser }) => {
  // Scripts that Next / next-themes put in the HTML must carry the nonce; chunks inserted later by
  // those trusted scripts have none and are allowed by 'strict-dynamic' (so: check the HTML, not the DOM).
  const ctx = await asUser(browser, "admin.a");
  for (const route of ["/dashboard", "/hr", "/login"]) {
    const res = await ctx.request.get(route);
    const nonce = /'nonce-([A-Za-z0-9+/=]+)'/.exec(cspOf(res.headers()) ?? "")?.[1];
    expect(nonce, route).toBeTruthy();
    const tags = (await res.text()).match(/<script\b[^>]*>/g) ?? [];
    expect(tags.length, route).toBeGreaterThan(0);
    expect(tags.filter((t) => !t.includes(`nonce="${nonce}"`)), route).toEqual([]);
  }
  await ctx.close();
});

test("no CSP violations on key pages (light + dark)", async ({ browser }) => {
  test.setTimeout(6 * 60_000);
  const found: string[] = [];
  for (const theme of ["light", "dark"] as const) {
    const ctx = await asUser(browser, "admin.a");
    const page = await ctx.newPage();
    await page.addInitScript((t) => {
      try { localStorage.setItem("theme", t); } catch {}
      const w = window as unknown as { __csp: string[] };
      w.__csp = [];
      document.addEventListener("securitypolicyviolation", (e) => {
        w.__csp.push(`${e.effectiveDirective} ${e.blockedURI || "-"} ${e.sourceFile ? new URL(e.sourceFile, location.href).pathname : ""}:${e.lineNumber}`);
      });
    }, theme);
    for (const route of ["/login", ...PAGES]) {
      await page.goto(route, { waitUntil: "load" });
      await page.waitForTimeout(700);
      const v = await page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);
      for (const x of v) found.push(`${theme} ${route}: ${x}`);
    }
    await ctx.close();
  }
  expect(found).toEqual([]);
});

test("/api/csp-report accepts a report without a session", async ({ playwright, baseURL }) => {
  const anon = await playwright.request.newContext({ baseURL });
  const r = await anon.post("/api/csp-report", {
    headers: { "content-type": "application/csp-report" },
    data: JSON.stringify({ "csp-report": { "document-uri": `${baseURL}/login`, "effective-directive": "script-src-elem", "blocked-uri": "inline" } }),
  });
  expect(r.status()).toBe(204);
  const bad = await anon.post("/api/csp-report", { headers: { "content-type": "text/plain" }, data: "x" });
  expect(bad.status()).toBe(415);
  await anon.dispose();
});
