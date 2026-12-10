import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const title = `${stamp()} Зарлал`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from announcements where title like ${E2E + "%"}`; // targets / reads / reactions cascade
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("announcements: admin.a зарлал нийтэлнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/announcements/new");
  await page.getByPlaceholder("Зарлалын гарчиг").fill(title);
  await page.getByPlaceholder("Зарлалын агуулга...").fill("E2E·Зарлалын агуулга");
  await page.getByRole("button", { name: "Нийтлэх" }).click();
  await page.waitForURL(/\/announcements(\/[0-9a-f-]{36})?$/);
  await page.goto("/announcements");
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await ctx.close();
});

test("announcements: emp1.a харж, нээгээд уншсан болгоно", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/announcements");
  const card = page.getByRole("link", { name: new RegExp(title) });
  await expect(card).toBeVisible();
  const [before] = await sql`select count(*)::int as n from announcement_reads r join announcements a on a.id=r.announcement_id where a.title=${title}`;
  expect(before.n).toBe(0);
  await card.click();
  // Wait for the detail page: the list shows the same preview text more than once, so reading it before
  // the navigation lands hit a strict-mode violation on CI.
  await page.waitForURL(/\/announcements\/[0-9a-f-]{36}$/);
  await expect(page.getByText("E2E·Зарлалын агуулга")).toBeVisible();
  await expect.poll(async () => {
    const [r] = await sql`select count(*)::int as n from announcement_reads r join announcements a on a.id=r.announcement_id where a.title=${title}`;
    return r.n;
  }).toBe(1);
  await page.goto("/announcements");
  await expect(page.getByRole("link", { name: new RegExp(title) })).toBeVisible();
  await ctx.close();
});
