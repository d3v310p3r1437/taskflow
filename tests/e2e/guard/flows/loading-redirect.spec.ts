import { test, expect } from "@playwright/test";
import { openAs } from "./_db";

// RM-15 / D-51: these pages render under a loading.tsx; their permission check lives in a layout
// outside the Suspense boundary, so a denied user gets a real HTTP redirect (not a 200 + mid-stream one).
const RESTRICTED = ["/audit-logs", "/organizations", "/roles", "/users", "/units", "/hr", "/work-schedule"];

test("loading-тэй хязгаартай хуудсууд эрхгүй хэрэглэгчийг жинхэнэ redirect-ээр /forbidden руу явуулна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  for (const route of RESTRICTED) {
    const res = await page.request.get(route, { maxRedirects: 0 });
    expect([307, 308], route).toContain(res.status());
    expect(res.headers()["location"] ?? "", route).toContain("/forbidden");
  }
  await ctx.close();
});

test("loading-тэй хуудас эрхтэй хэрэглэгчид 200 + агуулгатай нээгдэнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  const res = await page.request.get("/hr", { maxRedirects: 0 });
  expect(res.status()).toBe(200);
  await page.goto("/hr");
  await expect(page.getByRole("heading", { name: "Хүний нөөц" })).toBeVisible();
  await ctx.close();
});
