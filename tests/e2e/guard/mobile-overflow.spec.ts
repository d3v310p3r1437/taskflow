/**
 * 9.6 (D-49): no page scrolls horizontally on a 390px phone. Wide tables must live in their own
 * `overflow-x-auto` container (or a mobile card list); the page itself never gets a sideways scrollbar.
 * Every page route as admin.a (sees the most UI). Failures name the outermost overflowing elements.
 */
import { expect, test } from "@playwright/test";
import { asUser, routeMap } from "./fixtures";

test("mobile 390px: no page overflows horizontally", async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const routes = await routeMap();
  const ctx = await asUser(browser, "admin.a");
  const page = await ctx.newPage();
  await page.setViewportSize({ width: 390, height: 844 });
  const offenders: string[] = [];
  const notMeasured: string[] = [];
  let measured = 0;

  for (const [tpl, url] of routes) {
    await page.goto(url, { waitUntil: "load", timeout: 30_000 }).catch(() => null);
    await page.waitForTimeout(200);
    // A redirect (sign-in lost, /forbidden, alias route) means this page was not actually measured.
    const final = new URL(page.url()).pathname;
    expect(final, "session lost while measuring").not.toBe("/login");
    if (final !== new URL(url, page.url()).pathname) { notMeasured.push(`${tpl} → ${final}`); continue; }
    measured++;
    const r = await page.evaluate(() => {
      // The app shell is overflow-hidden; <main> is the page scroller (signed-out pages: the document).
      const scroller = (document.querySelector("main") as HTMLElement | null) ?? document.documentElement;
      const sBox = scroller.getBoundingClientRect();
      const vw = Math.min(document.documentElement.clientWidth, sBox.left + scroller.clientWidth);
      const overflow = Math.max(
        document.documentElement.scrollWidth - document.documentElement.clientWidth,
        scroller.scrollWidth - scroller.clientWidth,
      );
      const culprits: string[] = [];
      if (overflow > 1) {
        for (const el of Array.from(document.querySelectorAll<HTMLElement>(scroller === document.documentElement ? "body *" : "main *"))) {
          const box = el.getBoundingClientRect();
          if (box.width === 0 || box.right <= vw + 1) continue;
          let p = el.parentElement, contained = false;
          while (p && p !== document.body && p !== scroller) {
            const ox = getComputedStyle(p).overflowX;
            if (ox !== "visible" && p.getBoundingClientRect().right <= vw + 1) { contained = true; break; }
            p = p.parentElement;
          }
          if (contained) continue;
          if (el.parentElement && el.parentElement !== scroller && el.parentElement !== document.body && el.parentElement.getBoundingClientRect().right > vw + 1) continue;
          culprits.push(`<${el.tagName.toLowerCase()} class="${String(el.className).slice(0, 60)}"> +${Math.round(box.right - vw)}px`);
          if (culprits.length >= 3) break;
        }
      }
      // Tab bars must not scroll sideways either (9b smoke: /tasks tabs) — they wrap on phones.
      for (const nav of Array.from(document.querySelectorAll<HTMLElement>("main nav, main nav > ul"))) {
        if (nav.scrollWidth > nav.clientWidth + 1) culprits.push(`tab bar <${nav.tagName.toLowerCase()} aria-label="${nav.getAttribute("aria-label") ?? nav.parentElement?.getAttribute("aria-label") ?? ""}"> scrolls +${nav.scrollWidth - nav.clientWidth}px`);
      }
      return { overflow: culprits.length && overflow <= 1 ? 2 : overflow, culprits };
    });
    if (r.overflow > 1) offenders.push(`${tpl} (+${r.overflow}px): ${r.culprits.join("; ")}`);
  }
  await ctx.close();
  // admin.a sees almost everything; a big drop means the guard stopped measuring real pages.
  expect(measured, `measured ${measured}/${routes.size}; redirected: ${notMeasured.join(", ")}`).toBeGreaterThan(routes.size * 0.7);
  expect(offenders).toEqual([]);
});
