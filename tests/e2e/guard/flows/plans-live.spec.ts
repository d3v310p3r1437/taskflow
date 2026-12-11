import { test, expect } from "@playwright/test";
import { openAs, connect, E2E, runStart, cleanSideEffects, type Sql } from "./_db";

// RM-01a follow-up: searchable owner picker limited to the plan's unit (+ sub-units), and realtime —
// the other side's open page updates without a reload.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
const ts = Date.now();
const PLAN = `${E2E}${ts} live-төлөвлөгөө`;
const UNIT_PLAN = `${E2E}${ts} нэгжийн-төлөвлөгөө`;
const ITEM1 = `${E2E}${ts} зорилт-1`;
const ITEM2 = `${E2E}${ts} зорилт-2`;
const ids = { org: "", admin: "", emp: "", plan: "", unitPlan: "", unit: "" };
let empName = "";
let outsider = "";

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const people = await sql`select id, email, organization_id, last_name, first_name from users
                           where email in ('admin.a@test.local','emp1.a@test.local')`;
  const by = (e: string) => people.find((p) => p.email === e)!;
  ids.org = by("admin.a@test.local").organization_id as string;
  ids.admin = by("admin.a@test.local").id as string;
  ids.emp = by("emp1.a@test.local").id as string;
  empName = `${by("emp1.a@test.local").last_name ?? ""} ${by("emp1.a@test.local").first_name ?? ""}`.trim();

  const [p] = await sql`insert into plans (organization_id, title, period_type, period_year, start_date, end_date, status, created_by)
                        values (${ids.org}, ${PLAN}, 'yearly', 2026, '2026-01-01', '2026-12-31', 'active', ${ids.admin}) returning id`;
  ids.plan = p.id as string;
  await sql`insert into plan_items (organization_id, plan_id, title, owner_id, target_value, unit_of_measure)
            values (${ids.org}, ${ids.plan}, ${ITEM1}, ${ids.emp}, 10, 'ш')`;

  // A unit plan for emp1.a's primary unit; someone with no membership in that unit's subtree must not be offered.
  const [u] = await sql`select org_unit_id from user_org_units where user_id = ${ids.emp} order by is_primary desc limit 1`;
  ids.unit = u.org_unit_id as string;
  const [up] = await sql`insert into plans (organization_id, org_unit_id, title, period_type, period_year, start_date, end_date, created_by)
                         values (${ids.org}, ${ids.unit}, ${UNIT_PLAN}, 'yearly', 2026, '2026-01-01', '2026-12-31', ${ids.admin}) returning id`;
  ids.unitPlan = up.id as string;
  const [o] = await sql`with recursive tree as (select id from org_units where id = ${ids.unit}
                          union all select c.id from org_units c join tree t on c.parent_id = t.id)
                        select u.last_name, u.first_name from users u
                        where u.organization_id = ${ids.org} and u.is_active
                          and not exists (select 1 from user_org_units m where m.user_id = u.id and m.org_unit_id in (select id from tree))
                        order by u.first_name limit 1`;
  expect(o, "seed: an active user outside emp1.a's unit subtree").toBeTruthy();
  outsider = `${o.last_name ?? ""} ${o.first_name ?? ""}`.trim();
});

test.afterAll(async () => {
  await sql`delete from plans where title like ${E2E + ts + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("хариуцагч хайж сонгоно; нэгжийн төлөвлөгөөнд нэгжээс гадуурх хүн гарахгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(`/plans/${ids.unitPlan}`);
  await page.getByRole("button", { name: "Зорилт нэмэх" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel("Хариуцагч").click();
  const search = dlg.getByPlaceholder("Ажилтан хайх…");
  await search.fill(outsider);
  await expect(dlg.getByText("Ажилтан олдсонгүй")).toBeVisible();
  await search.fill(empName);
  await dlg.getByRole("option", { name: empName }).click();
  await expect(dlg.getByLabel("Хариуцагч")).toContainText(empName);
  await ctx.close();
});

test("realtime: менежер зорилт нэмэхэд ажилтанд, ажилтан илгээхэд менежерт шууд харагдана", async ({ browser }) => {
  const mgr = await openAs(browser, "admin.a");
  const emp = await openAs(browser, "emp1.a");
  await mgr.page.goto(`/plans/${ids.plan}`);
  await emp.page.goto("/plans");
  await expect(emp.page.getByRole("article", { name: ITEM1 })).toBeVisible();

  // manager adds an item for emp1.a → it appears on emp1.a's open page
  await mgr.page.getByRole("button", { name: "Зорилт нэмэх" }).click();
  const dlg = mgr.page.getByRole("dialog");
  await dlg.getByLabel(/^Зорилт/).fill(ITEM2);
  await dlg.getByLabel("Хариуцагч").click();
  await dlg.getByPlaceholder("Ажилтан хайх…").fill(empName);
  await dlg.getByRole("option", { name: empName }).click();
  await dlg.getByRole("button", { name: "Хадгалах" }).click();
  await expect(emp.page.getByRole("article", { name: ITEM2 })).toBeVisible({ timeout: 10_000 });

  // emp1.a submits → the manager's open plan page shows the report under review
  const card = emp.page.getByRole("article", { name: ITEM1 });
  await card.getByRole("button", { name: "Биелэлт бичих" }).click();
  await emp.page.getByRole("dialog").getByLabel(/Бодит утга/).fill("5");
  await emp.page.getByRole("dialog").getByRole("button", { name: "Хянуулахаар илгээх" }).click();
  const row = mgr.page.locator("li", { has: mgr.page.getByText(ITEM1, { exact: true }) }).first();
  await expect(row.getByText("Хянагдаж байна")).toBeVisible({ timeout: 10_000 });

  // manager approves from the review tab → emp1.a sees 50% without a reload
  await mgr.page.goto("/plans?tab=review");
  await mgr.page.getByRole("article", { name: ITEM1 }).getByRole("button", { name: "Батлах" }).click();
  await expect(emp.page.getByRole("article", { name: ITEM1 }).getByText("50%")).toBeVisible({ timeout: 10_000 });
  await mgr.ctx.close();
  await emp.ctx.close();
});
