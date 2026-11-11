import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const title = `${stamp()} Хурал`;
const content = `${E2E}Үүрэг: тайлан бэлтгэх`;
let meetingUrl = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from meetings where title like ${E2E + "%"}`; // assignments → targets cascade
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("meetings: admin.a хурал үүсгэж, үүргийг emp1.a-д хуваарилна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/meetings/new");
  await page.getByPlaceholder("Хурлын нэр").fill(title);
  await page.locator('input[type="date"]').fill("2026-11-10");
  await page.getByRole("button", { name: "Хурал үүсгэх" }).click();
  await page.waitForURL(/\/meetings\/[0-9a-f-]{36}$/);
  meetingUrl = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  await page.getByRole("button", { name: "Үүрэг нэмэх" }).click();
  const dlg = page.locator("div.fixed.inset-0");
  await dlg.getByPlaceholder("Хурлаас өгсөн үүрэг даалгаврыг тайлбарлана уу...").fill(content);
  await dlg.getByRole("button", { name: "Хэрэглэгчээр" }).click();
  await dlg.getByPlaceholder("Хэрэглэгч хайх...").fill("Анар");
  await dlg.getByLabel(/Болд Анар/).check();
  await dlg.getByRole("button", { name: "Үүрэг нэмэх" }).click();
  await expect(page.getByText(content)).toBeVisible();
  await expect(page.getByText(/Болд Анар/).first()).toBeVisible();
  await ctx.close();
});

test("meetings: emp1.a биелэлт бичиж илгээнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto(meetingUrl);
  await expect(page.getByText(content)).toBeVisible();
  await page.getByRole("button", { name: "Биелэлт бичих" }).click();
  await page.getByPlaceholder("Үүргийн биелэлтийн дэлгэрэнгүй тайлбар бичнэ үү...").fill("E2E·Биелэлт бэлэн");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("E2E·Биелэлт бэлэн")).toBeVisible();
  await page.getByRole("button", { name: "Зөвшөөрөх" }).click();
  await expect(page.getByText(/Илгээсэн:/)).toBeVisible();
  await ctx.close();
});

test("meetings: admin.a биелэлтийг үнэлнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(meetingUrl);
  await expect(page.getByText("E2E·Биелэлт бэлэн")).toBeVisible();
  await page.getByRole("button", { name: "Үнэлэх", exact: true }).click();
  const dlg = page.locator("div.fixed.inset-0");
  await dlg.getByPlaceholder("0–100").fill("85");
  await dlg.getByRole("button", { name: "Үнэлэх", exact: true }).click();
  await expect(page.getByText("85%").first()).toBeVisible();
  await expect(page.getByText(/Үнэлэгдсэн:/)).toBeVisible();
  await ctx.close();
});
