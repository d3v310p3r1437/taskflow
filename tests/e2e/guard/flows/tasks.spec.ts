import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const title = `${stamp()} Даалгавар`;
let taskUrl = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from tasks where title like ${E2E + "%"}`; // task_actions / extension requests cascade
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("tasks: manager.a даалгавар үүсгэж emp1.a-д онооно", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.goto("/tasks/new");
  await page.getByPlaceholder("Даалгаврын агуулгыг бичнэ үү...").fill(title);
  await page.getByPlaceholder("Хайх...").first().fill("Анар");
  await page.getByRole("button", { name: /Болд Анар/ }).click();
  await expect(page.getByText("1 сонгосон")).toBeVisible();
  await page.getByRole("button", { name: "Даалгавар өгөх" }).click();
  await page.waitForURL("**/tasks?tab=assigned");
  await page.getByRole("button", { name: new RegExp(title) }).click(); // batch row → assignees
  const link = page.getByRole("link", { name: /Болд Анар/ }).first();
  await expect(link).toBeVisible();
  taskUrl = new URL((await link.getAttribute("href"))!, page.url()).pathname;
  await ctx.close();
});

test("tasks: emp1.a биелэлт илгээнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/tasks/my");
  await expect(page.getByText(title)).toBeVisible();
  await page.goto(taskUrl);
  await expect(page.getByText("Шинэ", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Биелэлт илгээх" }).click();
  await page.getByPlaceholder("Хийсэн ажлын дэлгэрэнгүй тайлбар...").fill("E2E·Биелэлт: хийж дууслаа");
  await page.getByRole("button", { name: "Илгээх", exact: true }).click();
  await expect(page.getByText("Илгээсэн", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("E2E·Биелэлт: хийж дууслаа").first()).toBeVisible();
  await ctx.close();
});

test("tasks: manager.a төлөвийг харж, од өгөөд хаана", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.goto(taskUrl);
  await expect(page.getByText("Илгээсэн", { exact: true }).first()).toBeVisible();
  await page.getByRole("button", { name: "Хаах", exact: true }).filter({ hasText: "Хаах" }).click();
  await page.getByRole("button", { name: "5 од" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Хаах", exact: true }).click();
  await expect(page.getByText("Хаасан", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("button", { name: "Биелэлт илгээх" })).toHaveCount(0);
  await ctx.close();
});

// TASK-008 / Q-44: the assigner reopens a closed task with a reason; the star rating is cleared, audited
test("tasks: manager.a хаасан даалгаврыг шалтгаантай дахин нээнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.goto(taskUrl);
  await page.getByRole("button", { name: "Дахин нээх" }).click();
  await page.getByLabel(/Шалтгаан/).fill("E2E·Нэмэлт засвар шаардлагатай");
  await page.getByRole("dialog").getByRole("button", { name: "Дахин нээх" }).click();
  await expect(page.getByText("Даалгавар дахин нээгдлээ.")).toBeVisible();
  const [t] = await sql`select status, star_rating, closed_at from tasks where title = ${title}`;
  expect(t).toMatchObject({ status: "in_progress", star_rating: null, closed_at: null });
  await expect.poll(async () => {
    const [a] = await sql`select count(*)::int as n from audit_logs where action = 'task.reopened' and created_at >= ${since}`;
    return a.n;
  }).toBeGreaterThan(0);
  await ctx.close();
});

test("tasks: emp1.a дахин нээгдсэн даалгаварт биелэлт илгээх боломжтой", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto(taskUrl);
  await expect(page.getByRole("button", { name: "Биелэлт илгээх" })).toBeVisible();
  await ctx.close();
});
