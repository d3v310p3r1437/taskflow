import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, E2E, type Sql } from "./_db";

// RM-05: concessional retirement basis (2023 pension law, 5.1.2–5.1.7) set by HR.
let sql: Sql;
let since: Date;
const ts = Date.now();

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  const ids = (await sql`select id from users where email like ${`e2e.rm05.${ts}.%@test.local`}`).map((r) => r.id as string);
  if (ids.length) {
    await sql`delete from employee_profiles where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
  await cleanSideEffects(sql, since);
  await sql.end();
});

async function makeEmployee(tag: string, opts: { foreign: boolean; gender: string; birthDate: string; basis?: string }) {
  const [org] = await sql`select id from organizations where slug = 'taskflow-demo'`;
  const lastName = `${E2E}Тэтгэвэр${tag}${ts}`;
  const [u] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_foreign, is_active)
                        values (${org.id}, ${lastName}, 'Ажилтан', ${`e2e.rm05.${ts}.${tag}@test.local`}, ${lastName}, ${opts.foreign}, true)
                        returning id`;
  await sql`insert into employee_profiles (user_id, organization_id, gender, birth_date, pension_basis)
            values (${u.id}, ${org.id}, ${opts.gender}, ${opts.birthDate}, ${opts.basis ?? "general"})`;
  return { id: u.id as string, lastName };
}

function yearsAgo(n: number): string {
  const d = new Date();
  return `${d.getFullYear() - n}-01-15`;
}

test("RM-05: ХН 5.1.7 сонгоход огноо заавал, хадгалахад детальд гарч audit бичигдэнэ", async ({ browser }) => {
  const emp = await makeEmployee("edit", { foreign: true, gender: "female", birthDate: "1985-03-03" });
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto(`/hr/${emp.id}/edit`);

  await page.locator("#pensionBasis").selectOption("5.1.7");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("Энэ талбарыг бөглөнө үү.")).toBeVisible();

  await page.locator("#pensionEligibleDate").fill("2031-06-30");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await page.waitForURL(/\/hr(\?|$)/); // edit returns to the list
  await page.goto(`/hr/${emp.id}`);
  await expect(page.getByText("5.1.7 — урлаг, төмөр замын хамгаалалт · 2031-06-30")).toBeVisible();

  const [row] = await sql`select pension_basis, pension_eligible_date::text as d from employee_profiles where user_id = ${emp.id}`;
  expect(row).toEqual({ pension_basis: "5.1.7", d: "2031-06-30" });
  await expect.poll(async () => (await sql`select 1 from audit_logs where action = 'employee.pension_basis_changed'
                                               and target_id = ${emp.id} and created_at >= ${since}`).length).toBe(1);
  await ctx.close();
});

test("RM-05: 5.1.4 (эм 45) үндэслэлтэй ажилтан дашбоардад «хүрсэн» badge-тэй гарна", async ({ browser }) => {
  // 46-year-old woman: general rule (≥ 57) would not list her; 5.1.4 makes her "reached".
  const emp = await makeEmployee("dash", { foreign: false, gender: "female", birthDate: yearsAgo(46), basis: "5.1.4" });
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/hr?tab=dashboard");
  const item = page.getByRole("link", { name: new RegExp(emp.lastName) });
  await expect(item).toBeVisible();
  await expect(item.getByTitle("5.1.4 — газрын доор, хортой, халуун")).toContainText("5.1.4");
  await expect(item.getByText(/Насанд хүрсэн/)).toBeVisible();
  await ctx.close();
});
