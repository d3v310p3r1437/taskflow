import { test, expect, type Browser } from "@playwright/test";
import { asUser } from "../fixtures";

// PWA stage 2: public files, the offline page (nothing else is stored), who is offered the installation, the "new version" notice.
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const ANDROID = "Mozilla/5.0 (Linux; Android 14; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36";
const phone = async (browser: Browser, userAgent: string) => {
  const ctx = await browser.newContext({ storageState: "test-results/.auth/emp1.a.json", userAgent, viewport: { width: 390, height: 844 }, hasTouch: true });
  return { ctx, page: await ctx.newPage() };
};

test("апп-ын файлууд нэвтрэлтгүй нээгдэнэ, хувилбарын хаяг нээгдэхгүй", async ({ browser }) => {
  const ctx = await browser.newContext();
  for (const [path, type] of [["/manifest.webmanifest", "json"], ["/sw.js", "javascript"], ["/offline.html", "html"], ["/icons/icon-192.png", "png"], ["/icons/apple-touch-icon.png", "png"]]) {
    const res = await ctx.request.get(path, { maxRedirects: 0 });
    expect(res.status(), path).toBe(200);
    expect(res.headers()["content-type"], path).toContain(type);
  }
  expect((await ctx.request.get("/api/version", { maxRedirects: 0 })).status()).toBe(307);
  await ctx.close();
});

test("сүлжээ тасарвал тайлбартай хуудас; утсанд өөр юу ч хадгалахгүй", async ({ browser }) => {
  const { ctx, page } = await phone(browser, ANDROID);
  await page.goto("/dashboard");
  await expect(page.locator("link[rel=manifest]")).toHaveAttribute("href", "/manifest.webmanifest");
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.goto("/policies");
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  const stored = await page.evaluate(async () => {
    const urls: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) urls.push(new URL(r.url).pathname);
    return urls;
  });
  expect(stored).toEqual(["/offline.html"]);
  await ctx.setOffline(true);
  await page.goto("/trips");
  await expect(page.getByRole("heading", { name: "Системтэй холбогдож чадсангүй" })).toBeVisible();
  await ctx.setOffline(false);
  await page.getByRole("link", { name: "Дахин оролдох" }).click();
  await expect(page).toHaveURL(/\/trips$/);
  await expect(page.getByTestId("mobile-tab-bar")).toBeVisible();
  await ctx.close();
});

test("iPhone: карт, зааврын алхам; хаасан бол дахин гарахгүй ч Цэсэнд үлдэнэ. Компьютерт карт байхгүй", async ({ browser }) => {
  const { ctx, page } = await phone(browser, IPHONE);
  await page.goto("/dashboard");
  const card = page.getByTestId("install-card");
  await card.getByRole("link").click();
  await expect(page.getByRole("region", { name: "iPhone, iPad" }).getByRole("listitem")).toHaveCount(4);
  await expect(page.getByRole("region", { name: "Android" })).toHaveCount(0);
  await page.goto("/dashboard");
  await card.getByRole("button", { name: "Дахиж харуулахгүй" }).click();
  await expect(card).toHaveCount(0);
  await page.reload();
  await expect(page.getByTestId("my-inbox")).toBeVisible();
  await expect(card).toHaveCount(0);
  await page.getByTestId("mobile-tab-bar").getByRole("button", { name: /Цэс/ }).click();
  await page.getByTestId("mobile-menu").getByRole("link", { name: "Утсандаа суулгах" }).click();
  await expect(page).toHaveURL(/\/install$/);
  await ctx.close();
  const pc = await asUser(browser, "emp1.a");
  const p = await pc.newPage();
  await p.goto("/install");
  await expect(p.getByRole("region", { name: "Android" })).toBeVisible();
  await expect(p.getByRole("region", { name: "iPhone, iPad" })).toBeVisible();
  await pc.close();
});

test("Android: browser зөвшөөрвөл нэг товчоор суулгана", async ({ browser }) => {
  const { ctx, page } = await phone(browser, ANDROID);
  await page.goto("/install");
  await expect(page.getByRole("region", { name: "Android" })).toBeVisible();
  await page.evaluate(() => {
    const e = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt: async () => { (window as { asked?: boolean }).asked = true; }, userChoice: Promise.resolve({ outcome: "accepted" }) });
    window.dispatchEvent(e);
  });
  await page.getByRole("button", { name: "Суулгах" }).click();
  expect(await page.evaluate(() => (window as { asked?: boolean }).asked)).toBe(true);
  await ctx.close();
});

test("deploy-ийн дараа шинэ хувилбарын мэдэгдэл гарч, ижил хувилбарт гарахгүй", async ({ browser }) => {
  const ctx = await asUser(browser, "emp1.a");
  const page = await ctx.newPage();
  await page.clock.install();
  await page.goto("/policies");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  const notice = page.getByText("Системийн шинэ хувилбар гарлаа");
  const same = page.waitForResponse(/\/api\/version/);
  await page.clock.runFor(16 * 60_000);
  expect((await (await same).json()).build).toMatch(/^[0-9a-z]{6,}$/);
  await expect(notice).toHaveCount(0); // the server and the page agree on the build
  await page.route("**/api/version", (r) => r.fulfill({ json: { build: "next-one" } }));
  await page.clock.runFor(16 * 60_000);
  await expect(notice).toBeVisible();
  const reloaded = page.waitForEvent("load");
  await page.getByRole("button", { name: "Шинэчлэх" }).click();
  await reloaded;
  await ctx.close();
});
