import { test, expect } from "@playwright/test";
import { openAs } from "./_db";

// 9.4: Mongolian not-found screens instead of Next's English defaults.
test("page states: unknown URL → «Хуудас олдсонгүй»", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  try {
    await page.goto("/no-such-page-9-4");
    await expect(page.getByRole("heading", { name: "Хуудас олдсонгүй" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Нүүр хуудас руу буцах" })).toHaveAttribute("href", "/dashboard");
    await expect(page.getByText("This page could not be found")).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});

test("page states: missing record inside the app → «Бичлэг олдсонгүй» with the app shell", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  try {
    await page.goto("/tasks/00000000-0000-4000-8000-000000000000");
    await expect(page.getByRole("heading", { name: "Бичлэг олдсонгүй" })).toBeVisible();
    await expect(page.getByRole("navigation").first()).toBeVisible(); // sidebar stays
  } finally {
    await ctx.close();
  }
});
