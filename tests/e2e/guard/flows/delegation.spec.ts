import { test, expect } from "@playwright/test";
import { openAs, connect, E2E, runStart, cleanSideEffects, type Sql } from "./_db";

// RM-04: emp1.a substitutes manager.a today — acts as the task giver and as the request assignee;
// work stays with manager.a; never on emp1.a's own items (conflict of interest).
let sql: Sql;
let since: Date;
const ids: { org: string; mgr: string; emp: string; hr: string } = { org: "", mgr: "", emp: "", hr: "" };
const ts = Date.now();
const T_OTHER = `${E2E}${ts} орлогч-даалгавар`;
const T_OWN = `${E2E}${ts} өөрийн-даалгавар`;
const R_TITLE = `${E2E}${ts} орлогч-хүсэлт`;

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const people = await sql`select id, email, organization_id from users
                           where email in ('manager.a@test.local','emp1.a@test.local','hr.a@test.local')`;
  const by = (e: string) => people.find((p) => p.email === e)!;
  ids.org = by("manager.a@test.local").organization_id as string;
  ids.mgr = by("manager.a@test.local").id as string;
  ids.emp = by("emp1.a@test.local").id as string;
  ids.hr = by("hr.a@test.local").id as string;

  await sql`insert into user_delegations (organization_id, delegator_id, delegate_id, starts_on, ends_on, note, created_by)
            values (${ids.org}, ${ids.mgr}, ${ids.emp}, current_date, current_date + 3, ${E2E + "орлолт"}, ${ids.mgr})`;
  // manager.a → hr.a, submitted: the substitute may return / close it
  await sql`insert into tasks (organization_id, title, assigned_to, assigned_by, priority, status, batch_id)
            values (${ids.org}, ${T_OTHER}, ${ids.hr}, ${ids.mgr}, 'normal', 'submitted', gen_random_uuid())`;
  // manager.a → emp1.a: the substitute's own work — never theirs to decide
  await sql`insert into tasks (organization_id, title, assigned_to, assigned_by, priority, status, batch_id)
            values (${ids.org}, ${T_OWN}, ${ids.emp}, ${ids.mgr}, 'normal', 'submitted', gen_random_uuid())`;
  // hr.a → manager.a request: the substitute may accept it
  await sql`insert into service_requests (organization_id, requester_id, assignee_id, title, body, status)
            values (${ids.org}, ${ids.hr}, ${ids.mgr}, ${R_TITLE}, 'e2e', 'new')`;
});

test.afterAll(async () => {
  await sql`delete from user_delegations where organization_id = ${ids.org} and (note like ${E2E + "%"} or created_at >= ${since})`;
  await sql`delete from tasks where title like ${E2E + ts + "%"}`;
  await sql`delete from service_requests where title like ${E2E + ts + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("орлогч өгөгчийн оронд даалгавар буцаана — түүхэнд «орлон», өөрийн даалгавар жагсаалтад орохгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/tasks?tab=substitute");
  await expect(page.getByRole("link", { name: T_OTHER })).toBeVisible();
  await expect(page.getByRole("link", { name: T_OWN })).toHaveCount(0);

  await page.getByRole("link", { name: T_OTHER }).click();
  await expect(page.getByText(/-г орлож байна/)).toBeVisible();
  await page.getByRole("button", { name: "Буцаах", exact: true }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("Орлогчоор буцаав");
  await page.getByRole("dialog").getByRole("button", { name: "Буцаах", exact: true }).click();
  await expect(page.getByText(/-г орлон\)/).first()).toBeVisible();

  const [row] = await sql`select ta.on_behalf_of from task_actions ta join tasks t on t.id = ta.task_id
                          where t.title = ${T_OTHER} and ta.action_type = 'returned'`;
  expect(row?.on_behalf_of).toBe(ids.mgr);
  await ctx.close();
});

test("орлогч хүлээн авагчийн оронд хүсэлт хүлээн авна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/requests");
  const row = page.getByText(R_TITLE).filter({ visible: true }).first(); // desktop table + mobile cards
  await expect(row).toBeVisible();
  await expect(page.getByText(/-г орлон$/).filter({ visible: true }).first()).toBeVisible();
  await row.click();
  await expect(page.getByText(/хүлээн авагч .*-г орлож байна/)).toBeVisible();
  await page.getByRole("button", { name: "Хүлээн авлаа" }).click();
  await expect.poll(async () => (await sql`select status from service_requests where title = ${R_TITLE}`)[0]?.status).toBe("in_progress");
  await ctx.close();
});

test("ажилтан өөрөө орлогч томилж, хүчингүй болгоно (/my-profile)", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/my-profile");
  const section = page.getByRole("region", { name: "Орлогч" });
  await section.getByRole("button", { name: "Орлогч томилох" }).click();
  const select = section.getByLabel("Орлогч", { exact: true });
  await expect(select.locator("option").nth(1)).toBeAttached();
  await select.selectOption({ index: 1 });
  await section.getByLabel("Тэмдэглэл (заавал биш)").fill(E2E + "өөрөө");
  await section.getByRole("button", { name: "Томилох" }).click();
  await expect(section.getByText("Идэвхтэй")).toBeVisible();

  await section.getByRole("button", { name: "Хүчингүй болгох" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Хүчингүй болгох" }).click();
  await expect(section.getByText("Хүчингүй", { exact: true })).toBeVisible();
  await ctx.close();
});
