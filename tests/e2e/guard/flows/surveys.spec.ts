import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const title = `${stamp()} Судалгаа`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from surveys where title like ${E2E + "%"}`; // questions/options/targets/responses/answers cascade
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("surveys: admin.a судалгаа үүсгэж нийтэлнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/surveys/manage/new");
  await page.getByPlaceholder("Судалгааны нэр...").fill(title);
  await page.getByRole("button", { name: "Чөлөөт текст" }).first().click();
  await page.getByPlaceholder("Асуултын текст...").fill("E2E·Таны санал?");
  await page.getByRole("button", { name: "Ноорог хадгалах" }).click();
  await page.waitForURL("**/surveys?tab=manage");
  const row = page.getByRole("row").filter({ hasText: title });
  await expect(row).toBeVisible();
  await row.getByRole("button", { name: "Нийтлэх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Нийтлэх" }).click();
  await expect(row.getByRole("button", { name: "Нийтлэх" })).toHaveCount(0);
  const [s] = await sql`select status from surveys where title = ${title}`;
  expect(s.status).toBe("published");
  await ctx.close();
});

test("surveys: emp1.a бөглөнө", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/surveys");
  await expect(page.getByText(title)).toBeVisible();
  await page.locator("div").filter({ hasText: title }).getByRole("link", { name: /Хариулах/ }).last().click();
  await page.waitForURL(/\/surveys\/[0-9a-f-]{36}\/respond$/);
  await page.getByPlaceholder("Хариултаа бичнэ үү...").fill("E2E·Миний санал");
  await page.getByRole("button", { name: "Илгээх" }).click();
  await expect(page.getByText("Хариулт хадгалагдлаа.")).toBeVisible();
  const [r] = await sql`select count(*)::int as n from survey_responses sr join surveys s on s.id = sr.survey_id where s.title = ${title}`;
  expect(r.n).toBe(1);
  await ctx.close();
});
