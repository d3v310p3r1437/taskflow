import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const ts = Date.now();
const lastName = `${E2E}Тест${ts}`;
const firstName = "Ажилтан";
const email = `e2e.${ts}@test.local`;

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  // users → accounts / employee_profiles (→ appointments, details…) / user_org_units / user_roles cascade
  const ids = (await sql`select id from users where email like 'e2e.%@test.local'`).map((r) => r.id as string);
  if (ids.length) {
    await sql`delete from employee_profiles where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("hr: hr.a шинэ ажилтан бүртгэж, жагсаалтад харагдана", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/hr/new");
  await page.getByPlaceholder("Дорж").fill(lastName);
  await page.getByPlaceholder("Болд").fill(firstName);
  await page.locator("label[for=isForeign]").click(); // Монгол → Гадаад (no register number needed)
  await page.locator("#birthDate").fill("1995-05-05");
  await page.locator("#gender").selectOption("male");
  await page.getByPlaceholder("example@mail.com").fill(email);
  await page.getByPlaceholder("Хамгийн багадаа 8 тэмдэгт").fill("E2e-Passw0rd!");
  await page.getByRole("button", { name: "Бүртгэх" }).click();
  await page.waitForURL(/\/hr\/[0-9a-f-]{36}/);
  await expect(page.getByText(lastName).first()).toBeVisible();

  await page.goto("/hr");
  await expect(page.getByRole("row").filter({ hasText: lastName })).toBeVisible();
  const [u] = await sql`select is_active from users where email = ${email}`;
  expect(u.is_active).toBe(true);
  await ctx.close();
});
