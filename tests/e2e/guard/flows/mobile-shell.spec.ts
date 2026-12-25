import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { cleanSideEffects, connect, openAs, orgAId, runStart, stamp, type Sql } from "./_db";

// Phone shell (PWA plan, stage 1): bottom bar, «＋», full-screen menu, «Буцах», «Танаас хүлээж буй»; desktop unchanged.
const PHONE = { width: 360, height: 740 };
let sql: Sql;
let since: Date;
let org = "";
const title = stamp();

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
});
test.afterAll(async () => {
  await sql`delete from tasks where title = ${title}`;
  await sql`delete from organization_modules where organization_id = ${org} and module_key = 'chat'`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("утас: доод мөр, ＋, цэсний хайлт, Буцах, хүлээгдэж буй жагсаалт", async ({ browser }) => {
  await sql`insert into tasks (organization_id, title, assigned_to, assigned_by, status, batch_id, due_date)
    select ${org}, ${title}, e.id, a.id, 'new', gen_random_uuid(), '2020-01-01' from users e, users a
    where e.organization_id = ${org} and a.organization_id = ${org} and e.email like 'emp1.a@%' and a.email like 'admin.a@%'`;
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.setViewportSize(PHONE);
  await page.goto("/dashboard");
  // The overdue reminder opens over the first page of the day
  const reminder = page.getByRole("dialog", { name: "Хугацаа хэтэрсэн даалгавар" });
  await reminder.getByRole("button", { name: "Хаах", exact: true }).click();
  const bar = page.getByTestId("mobile-tab-bar");
  await expect(bar.getByRole("link", { name: "Нүүр" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByTestId("my-inbox").getByRole("link", { name: /Хийх даалгавар/ })).toContainText("Хугацаа хэтэрсэн");
  // Not again that day, neither inside the app nor after a reload; the next day once more
  await bar.getByRole("link", { name: "Чат" }).click();
  await expect(page).toHaveURL(/\/chat/);
  await page.goto("/trips");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForTimeout(1000); // it would open right after hydration
  await expect(reminder).toHaveCount(0);
  await page.evaluate(() => { for (const k of Object.keys(localStorage)) if (k.startsWith("overdue-seen:")) localStorage.setItem(k, "2020-01-01"); });
  await page.reload();
  await expect(reminder).toBeVisible();
  await sql`delete from tasks where title = ${title}`;
  await page.goto("/dashboard");
  await expect(bar).toBeVisible();

  // The bar is on screen and the page ends where the bar begins; every target is at least 44 px high
  const barBox = (await bar.boundingBox())!, main = (await page.locator("main").boundingBox())!;
  expect(barBox.y + barBox.height).toBeLessThanOrEqual(PHONE.height + 1);
  expect(main.y + main.height).toBeLessThanOrEqual(barBox.y + 1);
  for (const el of await bar.locator("a, button").all()) expect((await el.boundingBox())!.height).toBeGreaterThanOrEqual(44);

  await bar.getByRole("button", { name: "Шинэ хүсэлт, мэдээлэл" }).click();
  const add = page.getByRole("dialog", { name: "Юу хийх вэ?" });
  await expect(add.getByRole("link", { name: "Зөрчил, осол мэдээлэх" })).toBeVisible();
  await expect(add.getByRole("link", { name: "Даалгавар өгөх" })).toHaveCount(0); // no tasks:assign
  await add.getByRole("link", { name: "Томилолт хүсэх" }).click();
  await expect(page).toHaveURL(/\/trips\/new$/);
  await expect(add).toHaveCount(0);
  await page.getByRole("link", { name: "Буцах" }).click();
  await expect(page).toHaveURL(/\/trips$/);

  await bar.getByRole("button", { name: /Цэс/ }).click();
  const menu = page.getByTestId("mobile-menu");
  await menu.getByRole("searchbox", { name: "Цэснээс хайх" }).fill("журам");
  await expect(menu.getByRole("listitem")).toHaveCount(1);
  const axe = await new AxeBuilder({ page }).include("[data-testid=mobile-menu]").withTags(["wcag2a", "wcag2aa"]).analyze();
  expect(axe.violations.map((v) => v.id)).toEqual([]);
  await menu.getByRole("link", { name: "Дүрэм, журам" }).click();
  await expect(page).toHaveURL(/\/policies$/);
  await expect(menu).toHaveCount(0);
  await ctx.close();
});

test("＋ → Амралт хүсэх маягтыг шууд нээнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.setViewportSize(PHONE);
  await page.goto("/dashboard");
  await page.getByTestId("mobile-tab-bar").getByRole("button", { name: "Шинэ хүсэлт, мэдээлэл" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Амралт хүсэх" }).click();
  await expect(page.getByRole("dialog", { name: "Ээлжийн амралт хүсэх" })).toBeVisible();
  await expect(page).toHaveURL(/\/leave\?tab=my$/);
  await ctx.close();
});

test("унтраасан модулийн оронд дараагийнх нь орно; тест өгөгч зөвхөн тестээ харна", async ({ browser }) => {
  await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, 'chat', false)
    on conflict (organization_id, module_key) do update set is_enabled = false`;
  const e = await openAs(browser, "emp1.a");
  await e.page.setViewportSize(PHONE);
  await e.page.goto("/dashboard");
  const bar = e.page.getByTestId("mobile-tab-bar");
  await expect(bar.getByRole("link", { name: "Ирц" })).toBeVisible();
  await expect(bar.getByRole("link", { name: "Чат" })).toHaveCount(0);
  await e.ctx.close();

  const q = await openAs(browser, "quiz.a");
  await q.page.setViewportSize(PHONE);
  await q.page.goto("/quiz");
  const qBar = q.page.getByTestId("mobile-tab-bar");
  await expect(qBar.getByRole("link")).toHaveCount(1);
  await expect(qBar.getByRole("button", { name: "Шинэ хүсэлт, мэдээлэл" })).toHaveCount(0);
  await qBar.getByRole("button", { name: /Цэс/ }).click();
  await expect(q.page.getByTestId("mobile-menu").getByRole("link")).toHaveCount(0);
  await expect(q.page.getByTestId("mobile-menu").getByRole("button", { name: "Гарах" })).toBeVisible();
  await q.ctx.close();
});

test("компьютер: доод мөр, утасны жагсаалт харагдахгүй, хажуугийн цэс хэвээр", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/dashboard");
  await expect(page.getByRole("link", { name: "Дүрэм, журам", exact: true })).toBeVisible();
  for (const id of ["mobile-tab-bar", "my-inbox"]) await expect(page.getByTestId(id)).toBeHidden();
  await ctx.close();
});
