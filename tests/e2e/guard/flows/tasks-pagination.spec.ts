import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, orgAId, E2E, type Sql } from "./_db";

// RM-17 (D-40): /tasks lists are paged on the server (50 per page) with URL state.
let sql: Sql;
let since: Date;
const ts = String(Date.now());
const prefix = `${E2E}${ts} П-`;
const N = 55;
const OVERDUE = 3;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const org = await orgAId(sql);
  const [emp] = await sql`select id from users where email = 'emp1.a@test.local'`;
  const [mgr] = await sql`select id from users where email = 'manager.a@test.local'`;
  const [unit] = await sql`select org_unit_id from user_org_units where user_id = ${emp.id} and is_primary`;
  // One batch per task; tasks 1..3 overdue (task 1 the most), the rest due in the future
  await sql`
    insert into tasks (organization_id, title, assigned_to, assigned_by, org_unit_id, priority, status, batch_id, due_date)
    select ${org}, ${prefix} || lpad(i::text, 2, '0'), ${emp.id}, ${mgr.id}, ${unit?.org_unit_id ?? null},
           case when i % 5 = 0 then 'urgent' else 'normal' end, 'new', gen_random_uuid(),
           case when i <= ${OVERDUE} then now() - make_interval(days => ${OVERDUE + 1} - i) else now() + make_interval(days => i) end
    from generate_series(1, ${N}) as i`;
});

test.afterAll(async () => {
  await sql`delete from tasks where title like ${prefix + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

const q = encodeURIComponent(prefix);
const cards = (page: import("@playwright/test").Page) => page.getByRole("link", { name: new RegExp(`${ts} П-`) });

test("RM-17: Миний даалгавар — 50 мөр, хуудаслалт, хайлт URL-д хадгалагдана", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/tasks");
  await page.getByRole("searchbox", { name: "Даалгавар хайх" }).fill(prefix);
  await page.waitForURL((u) => u.searchParams.get("q") === prefix);
  await expect(page.getByText(`${N} даалгавар олдлоо`)).toBeVisible();
  await expect(cards(page)).toHaveCount(50);
  // Active view order: overdue first (most overdue on top)
  await expect(cards(page).first()).toContainText(`${prefix}01`);
  await expect(page.getByText("1 / 2 хуудас")).toBeVisible();

  await page.getByRole("link", { name: "Дараах" }).click();
  await page.waitForURL((u) => u.searchParams.get("page") === "2" && u.searchParams.get("q") === prefix);
  await expect(cards(page)).toHaveCount(N - 50);
  await expect(page.getByText("2 / 2 хуудас")).toBeVisible();
  await ctx.close();
});

test("RM-17: шүүлтүүд (хэтэрсэн, зэрэг, LIKE escape) сервер дээр", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto(`/tasks?q=${q}`);
  // Controlled by the URL: the box flips once the server re-renders the list
  await page.getByLabel("Зөвхөн хэтэрсэн").click();
  await page.waitForURL((u) => u.searchParams.get("overdue") === "1");
  await expect(page.getByLabel("Зөвхөн хэтэрсэн")).toBeChecked();
  await expect(page.getByText(`${OVERDUE} даалгавар олдлоо`)).toBeVisible();
  await expect(cards(page)).toHaveCount(OVERDUE);

  await page.goto(`/tasks?q=${q}&priority=urgent`);
  await expect(page.getByText(`${N / 5} даалгавар олдлоо`)).toBeVisible();

  // "%" / "_" are literal characters, not wildcards
  for (const wildcard of ["%", "_"]) {
    await page.goto(`/tasks?q=${encodeURIComponent(`${ts}${wildcard}П`)}`);
    await expect(page.getByText("Шүүлтэнд тохирох даалгавар байхгүй байна.")).toBeVisible();
  }

  // Out-of-range / invalid params fall back instead of erroring
  await page.goto(`/tasks?q=${q}&page=999&priority=bogus&view=nope`);
  await expect(page.getByText("2 / 2 хуудас")).toBeVisible();
  await ctx.close();
});

test("RM-17: Өгсөн даалгавар — батчаар хуудаслана", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.goto(`/tasks?tab=assigned&q=${q}`);
  await expect(page.getByText(`${N} батч олдлоо`)).toBeVisible();
  await expect(page.getByText("1 / 2 хуудас")).toBeVisible();
  await page.goto(`/tasks?tab=assigned&q=${q}&page=2`);
  await expect(page.getByRole("button", { name: new RegExp(`${ts} П-`) })).toHaveCount(N - 50);
  await ctx.close();
});

test("RM-17: Нэгжийн даалгавар + статистик (SQL aggregate)", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.goto(`/tasks?tab=unit&q=${q}`);
  await expect(page.getByText(`${N} даалгавар олдлоо`)).toBeVisible();
  await expect(cards(page)).toHaveCount(50);

  await page.goto("/tasks?tab=unit&view=stats");
  await expect(page.getByRole("link", { name: "Статистик" })).toHaveAttribute("aria-current", "page");
  // emp1.a's row: the SQL aggregate matches a direct count (active / overdue columns)
  const [exp] = await sql`
    select count(*) filter (where t.status in ('new','in_progress','returned'))::int as active,
           count(*) filter (where t.status in ('new','in_progress','returned') and t.due_date < now())::int as overdue,
           u.last_name || ' ' || u.first_name as name
    from tasks t join users u on u.id = t.assigned_to
    where u.email = 'emp1.a@test.local' group by u.last_name, u.first_name`;
  const row = page.locator("div.grid").filter({ hasText: exp.name as string }).first();
  await expect(row).toBeVisible();
  await expect(row.locator(":scope > span").nth(1)).toHaveText(String(exp.active));
  await expect(row.locator(":scope > span").nth(2)).toHaveText(String(exp.overdue));
  expect(exp.active).toBeGreaterThanOrEqual(N);
  await page.getByRole("link", { name: "Энэ сар" }).click();
  await page.waitForURL((u) => u.searchParams.get("period") === "thisMonth");
  await expect(page.getByRole("link", { name: "Энэ сар" })).toHaveAttribute("aria-current", "page");
  await ctx.close();
});
