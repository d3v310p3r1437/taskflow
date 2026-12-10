// Phase 4.3 (HR and structure) exercised end to end (real browser + Next server + taskflow-dev-db):
//  - Q-46(2): HR cannot review a change request about their own record
//  - Q-46(3) / HR-016: the record changed after filing → HR sees the diff and must acknowledge it
//  - Q-46(1): the employee cancels a pending request from /my-profile
//  - ORG-006: a position used by an HR appointment cannot be deleted
import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from employee_change_requests where payload->>'phone2' like ${E2E + "%"}`;
  await sql`update employee_profiles ep set phone_2 = null from users u
            where u.id = ep.user_id and u.email in ('emp1.a@test.local', 'hr.a@test.local')`;
  await sql`delete from positions where name like ${E2E + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

const PROFILE_KEYS = ["phone2", "emergencyContactName", "emergencyContactRelation", "emergencyContactPhone", "permanentAddress", "temporaryAddress"];
const blank = () => Object.fromEntries(PROFILE_KEYS.map((k) => [k, null]));

/** A pending profile request filed by `email` about their own record. */
async function fileRequest(email: string, phone2: string): Promise<string> {
  const [u] = await sql`select u.id, ep.id as pid, ep.organization_id as org from users u
                        join employee_profiles ep on ep.user_id = u.id where u.email = ${email}`;
  const [r] = await sql`insert into employee_change_requests
      (employee_id, requested_by, organization_id, entity_type, action, payload, old_payload, status)
    values (${u.pid}, ${u.id}, ${u.org}, 'profile', 'update',
            ${sql.json({ ...blank(), phone2 })}, ${sql.json(blank())}, 'pending')
    returning id`;
  return r.id as string;
}

test("Q-46(2): ХН өөрийн бүртгэлийн хүсэлтийг шийдвэрлэх товчгүй", async ({ browser }) => {
  const phone = `${E2E}${Date.now()}`;
  const id = await fileRequest("hr.a@test.local", phone);
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/hr?tab=requests");
  const card = page.locator("div.rounded-xl").filter({ hasText: phone });
  await expect(card.getByText("Таны өөрийн хүсэлт тул өөр ХН-ийн ажилтан шийдвэрлэнэ.")).toBeVisible();
  await expect(card.getByRole("button", { name: "Батлах" })).toHaveCount(0);
  await ctx.close();
  const [r] = await sql`select status from employee_change_requests where id = ${id}`;
  expect(r.status).toBe("pending");
});

test("Q-46(3)/HR-016: бичлэг өөрчлөгдсөн бол зөрүүг харуулж, баталгаажуулсны дараа батална", async ({ browser }) => {
  const phone = `${E2E}${Date.now()}`;
  const id = await fileRequest("emp1.a@test.local", phone);
  // HR edits the same field directly after the request was filed; an unrelated edit (photo) would not count
  await sql`update employee_profiles ep set phone_2 = '99119911', updated_at = now()
            from users u where u.id = ep.user_id and u.email = 'emp1.a@test.local'`;

  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/hr?tab=requests");
  const card = page.locator("div.rounded-xl").filter({ hasText: phone });
  await expect(card.getByText("Хүсэлт гаргаснаас хойш дараах мэдээлэл өөрчлөгдсөн байна")).toBeVisible();
  await expect(card.getByText("99119911")).toBeVisible();

  await card.getByRole("button", { name: "Батлах" }).click();
  const dialog = page.getByRole("dialog");
  const confirm = dialog.getByRole("button", { name: "Батлах" });
  await expect(confirm).toBeDisabled(); // must acknowledge the changed field first
  await dialog.getByRole("checkbox").check();
  await confirm.click();
  await expect(dialog).toHaveCount(0);
  await ctx.close();

  await expect.poll(async () => (await sql`select status from employee_change_requests where id = ${id}`)[0].status).toBe("approved");
  const [p] = await sql`select ep.phone_2 from employee_profiles ep join users u on u.id = ep.user_id where u.email = 'emp1.a@test.local'`;
  expect(p.phone_2).toBe(phone);
});

test("Q-46(1): ажилтан хүлээгдэж буй хүсэлтээ /my-profile-аас цуцална", async ({ browser }) => {
  const phone = `${E2E}${Date.now()}`;
  const id = await fileRequest("emp1.a@test.local", phone);
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/my-profile");
  const section = page.getByRole("region", { name: /ХН-д хүлээгдэж буй хүсэлт/ });
  await expect(section).toBeVisible();
  await section.getByRole("button", { name: "Цуцлах" }).first().click();
  await page.getByRole("dialog").getByRole("button", { name: "Цуцлах" }).click();
  await expect.poll(async () => (await sql`select status from employee_change_requests where id = ${id}`)[0].status).toBe("cancelled");
  await ctx.close();
  // The action writes the audit fire-and-forget (`void writeAuditLog`) after the status update — poll it too
  // (a direct read raced the insert on CI).
  await expect.poll(async () => (await sql`select 1 from audit_logs where action = 'change_request.cancelled' and target_id = ${id}`).length).toBe(1);
});

test("ORG-006: ХН-ийн томилгооны түүхэнд ашиглагдсан албан тушаалыг устгахгүй", async ({ browser }) => {
  const name = `${E2E}Түр тушаал ${Date.now()}`;
  const [org] = await sql`select id from organizations where slug = 'taskflow-demo'`;
  const [pos] = await sql`insert into positions (organization_id, name) values (${org.id}, ${name}) returning id`;
  const [emp] = await sql`select ep.id from employee_profiles ep join users u on u.id = ep.user_id where u.email = 'emp1.a@test.local'`;
  // only a PAST appointment references it — deleting would null that history (FK set null)
  const [apt] = await sql`insert into employee_appointments (employee_id, organization_id, appointment_type, position_id, appointed_date, is_current, end_date)
                          values (${emp.id}, ${org.id}, 'tomilgoo', ${pos.id}, current_date - 400, false, current_date - 100) returning id`;
  try {
    const { ctx, page } = await openAs(browser, "admin.a");
    await page.goto("/positions");
    const row = page.getByRole("row").filter({ hasText: name });
    await row.getByTitle("Устгах").click();
    await page.getByRole("dialog").getByRole("button", { name: "Устгах" }).click();
    await expect(page.getByText(/устгах боломжгүй — ашиглагдаж байна: ХН-ийн 1 томилгоо/)).toBeVisible();
    await ctx.close();
    const [{ n }] = await sql`select count(*)::int as n from positions where id = ${pos.id}`;
    expect(n).toBe(1);
  } finally {
    await sql`delete from employee_appointments where id = ${apt.id}`;
  }
});
