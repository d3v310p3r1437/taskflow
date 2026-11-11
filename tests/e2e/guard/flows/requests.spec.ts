import { test, expect } from "@playwright/test";
import { knownBugE2E } from "../fixtures";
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

// First open by the assignee auto-starts the request during GET render (REQ-003); observed: that first render
// answers 404 (the action swallows an error after the status update) — the 2nd open works.
test("requests: хариуцагч шинэ хүсэлтийг анх нээхэд хуудас харагдана [known-bug REQ-003]", async ({ browser }) => {
  knownBugE2E("REQ-003");
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto(reqUrl);
  await expect(page.getByText(title).first()).toBeVisible({ timeout: 5000 });
  await ctx.close();
});

test("requests: hr.a хүсэлтийг гүйцэтгэж төлөв шилжүүлнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/requests");
  await expect(page.getByRole("link", { name: new RegExp(title) }).first()).toBeVisible();
  await page.goto(reqUrl); // status is already in_progress after the first (404) open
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
