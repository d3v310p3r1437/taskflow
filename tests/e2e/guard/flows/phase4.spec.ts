// Phase 4 changes exercised end to end (real browser + Next server + taskflow-dev-db):
//  - Q-31: a SECONDARY membership puts a person in a unit manager's task-assignment scope
//  - TASK-009 / Q-51: a task deadline is a date (today allowed), stored 23:59:59 Asia/Ulaanbaatar
//  - D-26: an admin lifts a sign-in lockout from the user edit page (audited)
//  - Q-35 / D-30: terminating an employee notifies the unit manager with a handover list and
//    ends access from the day after the departure date
import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const FINANCE = "Тест санхүүгийн хэлтэс А";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from tasks where title like ${E2E + "%"}`;
  await sql`update users set failed_login_count = 0, locked_until = null where email = 'emp3.a@test.local'`;
  await sql`delete from user_org_units uou using users u, org_units ou
            where uou.user_id = u.id and ou.id = uou.org_unit_id
              and u.email = 'hr.a@test.local' and ou.name = ${FINANCE} and uou.is_primary = false`;
  const ids = (await sql`select id from users where email like 'e2e.p4.%@test.local'`).map((r) => r.id as string);
  if (ids.length) {
    await sql`delete from employee_profiles where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
  await cleanSideEffects(sql, since);
  await sql.end();
});

async function unitId(name: string): Promise<string> {
  const [u] = await sql`select ou.id from org_units ou join organizations o on o.id = ou.organization_id
                        where o.slug = 'taskflow-demo' and ou.name = ${name}`;
  return u.id as string;
}

test("Q-31: хавсран гишүүнчлэлтэй хүн нэгжийн менежерийн даалгавар өгөх жагсаалтад орно", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  const picker = () => page.getByRole("button", { name: /Дорж Сараа/ });

  await page.goto("/tasks/new");
  await page.getByPlaceholder("Хайх...").first().fill("Сараа");
  await expect(picker()).toHaveCount(0); // hr.a is in another department — out of scope

  const [hr] = await sql`select id from users where email = 'hr.a@test.local'`;
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary, is_manager)
            values (${hr.id}, ${await unitId(FINANCE)}, false, false)`;

  await page.goto("/tasks/new");
  await page.getByPlaceholder("Хайх...").first().fill("Сараа");
  await expect(picker()).toBeVisible(); // secondary membership counts (Q-31)
  await ctx.close();
});

test("TASK-009: хугацаа нь огноо — өнөөдрийг сонгож болно, 23:59:59 UB гэж хадгална", async ({ browser }) => {
  const title = `${stamp()} Өнөөдрийн хугацаатай`;
  // the app's "today" is the Ulaanbaatar date (ubToday); CI's DB runs in UTC, so ask for UB explicitly —
  // `current_date` was a day behind between 00:00 and 08:00 UB and the form rejected it as past
  const [{ today }] = await sql`select (now() at time zone 'Asia/Ulaanbaatar')::date::text as today`;
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.goto("/tasks/new");
  const due = page.locator('input[name="dueDate"]');
  await expect(due).toHaveAttribute("type", "date");
  await page.getByPlaceholder("Даалгаврын агуулгыг бичнэ үү...").fill(title);
  await due.fill(today as string);
  await page.getByPlaceholder("Хайх...").first().fill("Анар");
  await page.getByRole("button", { name: /Болд Анар/ }).click();
  await page.getByRole("button", { name: "Даалгавар өгөх" }).click();
  await page.waitForURL("**/tasks?tab=assigned");

  const [t] = await sql`select to_char(due_date at time zone 'Asia/Ulaanbaatar', 'YYYY-MM-DD HH24:MI:SS') as due
                        from tasks where title = ${title}`;
  expect(t.due).toBe(`${today} 23:59:59`);
  await ctx.close();
});

test("D-26: админ түгжээг тайлж, audit-д бүртгэгдэнэ", async ({ browser }) => {
  const [emp] = await sql`update users set locked_until = now() + interval '10 minutes', failed_login_count = 0
                          where email = 'emp3.a@test.local' returning id`;
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(`/users/${emp.id}/edit`);
  await expect(page.getByText("Нэвтрэлт түр түгжигдсэн")).toBeVisible();
  await page.getByRole("button", { name: "Түгжээ тайлах" }).click();
  await page.getByRole("button", { name: "Тайлах", exact: true }).click();
  await expect(page.getByText("Нэвтрэлт түр түгжигдсэн")).toHaveCount(0);

  const [row] = await sql`select locked_until from users where id = ${emp.id}`;
  expect(row.locked_until).toBeNull();
  // Audit is written fire-and-forget (`void writeAuditLog`) — poll instead of a single read.
  await expect.poll(async () => (await sql`select 1 from audit_logs where action = 'auth.unlocked' and target_id = ${emp.id} and created_at >= ${since}`).length).toBe(1);
  await ctx.close();
});

test("Q-35/D-30: ажлаас чөлөөлөхөд менежерт хүлээлцэх мэдэгдэл очиж, дараагийн өдрөөс эрх хаагдана", async ({ browser }) => {
  // A throwaway employee in the finance department with one current appointment and an open task
  const ts = Date.now();
  const email = `e2e.p4.${ts}@test.local`;
  const lastName = `${E2E}Гарах${ts}`;
  const [org] = await sql`select id from organizations where slug = 'taskflow-demo'`;
  const finance = await unitId(FINANCE);
  const [u] = await sql`insert into users (organization_id, last_name, first_name, email, name, is_foreign, is_active)
                        values (${org.id}, ${lastName}, 'Ажилтан', ${email}, ${lastName}, true, true) returning id`;
  const [p] = await sql`insert into employee_profiles (user_id, organization_id) values (${u.id}, ${org.id}) returning id`;
  await sql`insert into employee_appointments (employee_id, organization_id, appointment_type, appointment_subtype, org_unit_id, appointed_date, is_current)
            values (${p.id}, ${org.id}, 'tomilgoo', 'undsen', ${finance}, current_date - 300, true)`;
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary, is_manager) values (${u.id}, ${finance}, true, false)`;
  const [mgr] = await sql`select id from users where email = 'manager.a@test.local'`;
  await sql`insert into tasks (organization_id, title, assigned_to, assigned_by, priority, status, batch_id)
            values (${org.id}, ${`${E2E}${ts} хүлээлцэх`}, ${u.id}, ${mgr.id}, 'normal', 'new', gen_random_uuid())`;

  // HR terminates through the employment tab, departure date = yesterday
  const [{ yesterday }] = await sql`select (current_date - 1)::text as yesterday`;
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto(`/hr/${u.id}`);
  await page.getByRole("tab", { name: "Ажил эрхлэлт" }).click();
  await page.getByRole("button", { name: "Үйлдэл ▾" }).click();
  await page.getByText("Чөлөөлөгдсөн", { exact: true }).click();
  await page.getByRole("dialog").locator('input[type="date"]').first().fill(yesterday as string);
  await page.getByRole("button", { name: "Баталгаажуулах" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await ctx.close();

  await expect.poll(async () => (await sql`select is_active from users where id = ${u.id}`)[0].is_active).toBe(false);
  const [prof] = await sql`select profile_status from employee_profiles where id = ${p.id}`;
  expect(prof.profile_status).toBe("archive");
  await expect.poll(async () => (await sql`
    select body from notifications
    where user_id = ${mgr.id} and type = 'employee_handover' and created_at >= ${since}`).map((n) => n.body as string).join("\n"))
    .toContain("1 хүлээн авсан даалгавар");
});
