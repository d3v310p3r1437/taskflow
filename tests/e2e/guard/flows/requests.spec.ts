import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const title = `${stamp()} Хүсэлт`;
let reqUrl = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from service_requests where title like ${E2E + "%"}`; // attachments cascade
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("requests: emp1.a хүсэлт гаргаж hr.a-д илгээнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/requests/new");
  await page.getByPlaceholder("Хүсэлтийн гарчиг...").fill(title);
  await page.getByRole("button", { name: /Ажилтан сонгоно уу/ }).click();
  await page.getByPlaceholder("Нэр, нэгжээр хайх...").fill("Сараа");
  await page.getByRole("button", { name: /Сараа/ }).first().click();
  await page.locator("[contenteditable=true]").first().fill("E2E·Хүсэлтийн агуулга");
  await page.getByRole("button", { name: "Илгээх", exact: true }).click();
  await page.waitForURL(/\/requests\/[0-9a-f-]{36}$/);
  reqUrl = new URL(page.url()).pathname;
  await expect(page.getByText(title).first()).toBeVisible();
  await ctx.close();
});

// REQ-003 / Q-47: opening does not change the status (only read_at, from the client);
// the "Хүлээн авлаа" button moves new → in_progress.
test("requests: хариуцагч нээхэд төлөв өөрчлөгдөхгүй, 'Хүлээн авлаа'-аар in_progress болно", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto(reqUrl);
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 5000 });
  await expect.poll(async () => {
    const [r] = await sql`select status, read_at from service_requests where title = ${title}`;
    return { status: r.status, read: r.read_at !== null };
  }).toEqual({ status: "new", read: true });
  await page.getByRole("button", { name: "Хүлээн авлаа" }).click();
  await expect(page.getByText("Хүсэлтийг хүлээн авлаа.")).toBeVisible();
  const [r] = await sql`select status from service_requests where title = ${title}`;
  expect(r.status).toBe("in_progress");
  await ctx.close();
});

test("requests: hr.a хүсэлтийг гүйцэтгэж төлөв шилжүүлнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/requests");
  await expect(page.getByRole("link", { name: new RegExp(title) }).first()).toBeVisible();
  await page.goto(reqUrl);
  await page.getByRole("button", { name: "Гүйцэтгэсэн" }).click();
  await page.getByPlaceholder("Юу хийснийг тайлбарлана уу...").fill("E2E·Гүйцэтгэл бичигдлээ");
  await page.getByRole("button", { name: "Гүйцэтгэлээ" }).click();
  await expect(page.getByText("Хүсэлт гүйцэтгэгдлээ.")).toBeVisible();
  const [r] = await sql`select status from service_requests where title = ${title}`;
  expect(r.status).toBe("completed");
  await ctx.close();
});

test("requests: emp1.a дууссан төлөвийг харна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto(reqUrl);
  await expect(page.getByText("Дууссан").first()).toBeVisible();
  await expect(page.getByText("E2E·Гүйцэтгэл бичигдлээ")).toBeVisible();
  await ctx.close();
});
