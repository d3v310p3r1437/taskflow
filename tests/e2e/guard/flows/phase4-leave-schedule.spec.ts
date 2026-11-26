// Phase 4.4 exercised end to end (real browser + Next server + taskflow-dev-db):
//  - decision 2026-11-18: HR can't approve their own annual leave (another HR user / admin does)
//  - Q-53: approving a monthly schedule moves it to "approved", snapshots the cells and notifies
//  - Q-41: the organization's leave-gap setting is saved from /leave/rules
import fs from "node:fs";
import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, E2E, type Sql } from "./_db";

function actionId(file: string, name: string): string {
  type Ref = { exportedName?: string; filename?: string };
  const m = JSON.parse(fs.readFileSync(".next/server/server-reference-manifest.json", "utf8")) as { node: Record<string, Ref & { workers: Record<string, Ref> }> };
  const is = (r: Ref) => r.exportedName === name && r.filename === file;
  for (const [id, v] of Object.entries(m.node)) if (is(v) || Object.values(v.workers).some(is)) return id;
  throw new Error(`action ${file}#${name} not in manifest (build first)`);
}

let sql: Sql;
let since: Date;
const YEAR = 2031; // a month nobody else touches
const MONTH = 3;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from annual_leave_requests where reason like ${E2E + "%"}`;
  await sql`delete from monthly_schedules where year = ${YEAR} and month = ${MONTH}`;
  await sql`delete from shift_types where name like ${E2E + "%"}`;
  await sql`update organizations set leave_min_gap_months = 0 where slug = 'taskflow-demo'`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("ХН өөрийн амралтын хүсэлтийг батлахгүй — өөр ХН / админ батална", async ({ browser }) => {
  const reason = `${E2E}${Date.now()} өөрийн амралт`;
  const [hr] = await sql`select u.id, ep.id as pid, ep.organization_id as org from users u
                         join employee_profiles ep on ep.user_id = u.id where u.email = 'hr.a@test.local'`;
  const [row] = await sql`insert into annual_leave_requests (organization_id, employee_id, requested_by, start_date, end_date, work_days, reason, status)
                          values (${hr.org}, ${hr.pid}, ${hr.id}, '2031-04-07', '2031-04-08', 2, ${reason}, 'pending') returning id`;

  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/leave?tab=requests");
  const tableRow = page.getByRole("row").filter({ hasText: "2031" }).first();
  await tableRow.getByRole("button", { name: /Зөвшөөрөх/ }).click();
  const confirm = page.getByRole("dialog").getByRole("button", { name: "Батлах" });
  if (await confirm.isVisible().catch(() => false)) await confirm.click();
  await expect(page.getByText("Өөрийн амралтын хүсэлтийг өөрөө шийдвэрлэх боломжгүй", { exact: false })).toBeVisible();
  await ctx.close();
  const [r] = await sql`select status from annual_leave_requests where id = ${row.id}`;
  expect(r.status).toBe("pending");
});

test("Q-53: сарын хуваарийг батлахад төлөв, snapshot, мэдэгдэл", async ({ browser }) => {
  const [org] = await sql`select id from organizations where slug = 'taskflow-demo'`;
  const [admin] = await sql`select id from users where email = 'admin.a@test.local'`;
  const [emp] = await sql`select ep.id, ep.user_id from employee_profiles ep join users u on u.id = ep.user_id where u.email = 'emp1.a@test.local'`;
  const [st] = await sql`insert into shift_types (organization_id, name, start_time, end_time, break_minutes, is_rotating, work_hours)
                         values (${org.id}, ${`${E2E}Ээлж`}, '08:00', '20:00', 60, true, 11)
                         returning id, start_time::text as start, work_hours`;
  const [sched] = await sql`insert into monthly_schedules (organization_id, year, month, created_by) values (${org.id}, ${YEAR}, ${MONTH}, ${admin.id}) returning id`;
  await sql`insert into schedule_entries (organization_id, schedule_id, employee_id, work_date, shift_type_id)
            values (${org.id}, ${sched.id}, ${emp.id}, ${`${YEAR}-0${MONTH}-03`}, ${st.id})`;

  // approveSchedule is what the page's "Батлах" button calls (the month picker would need ~60 clicks)
  const { ctx } = await openAs(browser, "admin.a");
  const res = await ctx.request.post("/work-schedule?tab=monthly", {
    headers: { "Next-Action": actionId("src/server/actions/monthly-schedule.ts", "approveSchedule"), "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component" },
    data: JSON.stringify([sched.id]),
  });
  expect(res.status()).toBe(200);
  await expect.poll(async () => (await sql`select status from monthly_schedules where id = ${sched.id}`)[0].status).toBe("approved");
  await ctx.close();

  const [cell] = await sql`select snap_start_time::text as s, snap_work_hours as h from schedule_entries where schedule_id = ${sched.id}`;
  expect(cell.s).toBe(st.start);
  expect(Number(cell.h)).toBe(Number(st.work_hours));
  // notify() is fire-and-forget (void) — wait for the insert instead of reading once
  await expect.poll(async () =>
    (await sql`select 1 from notifications where user_id = ${emp.user_id} and type = 'schedule_approved' and created_at >= ${since}`).length,
  ).toBe(1);
});

test("Q-41: амралт хоорондын зай байгууллагын тохиргоогоор хадгалагдана", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/leave?tab=settings");
  await page.locator("#leave-gap-months").selectOption("6");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("Тохиргоо хадгалагдлаа.")).toBeVisible();
  await ctx.close();
  const [o] = await sql`select leave_min_gap_months as m from organizations where slug = 'taskflow-demo'`;
  expect(o.m).toBe(6);
});
