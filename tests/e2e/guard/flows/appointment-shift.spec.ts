// 2026-12-22 backlog: secondary-only appointment warning, ending a secondary appointment keeps the primary
// unit, the position's shift is preselected in the employee's shift tab, schedule report name search.
import fs from "node:fs";
import { test, expect, type Page } from "@playwright/test";
import { openAs, connect, orgAId, runStart, cleanSideEffects, E2E, type Sql } from "./_db";

function actionId(file: string, name: string): string {
  type Ref = { exportedName?: string; filename?: string };
  const m = JSON.parse(fs.readFileSync(".next/server/server-reference-manifest.json", "utf8")) as { node: Record<string, Ref & { workers: Record<string, Ref> }> };
  const is = (r: Ref) => r.exportedName === name && r.filename === file;
  for (const [id, v] of Object.entries(m.node)) if (is(v) || Object.values(v.workers).some(is)) return id;
  throw new Error(`action ${file}#${name} not in manifest (build first)`);
}

test.describe.configure({ mode: "serial" });

const ts = Date.now();
const lastName = `${E2E}Овог${ts}`;
const firstName = "Хайлт";
const now = new Date();
const month1 = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;

let sql: Sql;
let since: Date;
const NIL = "00000000-0000-0000-0000-000000000000"; // keeps afterAll valid when setup fails early
let org = "", userId = NIL, profileId = NIL, unitId = NIL, posId = NIL, posShift = NIL, otherShift = NIL;
let createdSchedule: string | null = null;

const primaryUnit = async () =>
  (await sql`select org_unit_id, position_id from user_org_units where user_id = ${userId} and is_primary`)[0] ?? null;
const addAppointment = async (subtype: string) =>
  (await sql`insert into employee_appointments (organization_id, employee_id, appointment_type, appointment_subtype, org_unit_id, position_id, appointed_date, is_current)
             values (${org}, ${profileId}, 'tomilgoo', ${subtype}, ${unitId}, ${posId}, '2026-01-05', true) returning id`)[0].id as string;

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  [{ id: unitId }] = await sql`insert into org_units (organization_id, name) values (${org}, ${`${E2E}Нэгж${ts}`}) returning id` as unknown as [{ id: string }];
  [{ id: posId }] = await sql`insert into positions (organization_id, name, org_unit_id) values (${org}, ${`${E2E}Тушаал${ts}`}, ${unitId}) returning id` as unknown as [{ id: string }];
  const shift = async (name: string, start: string, end: string) =>
    (await sql`insert into shift_types (organization_id, name, start_time, end_time, break_minutes, is_rotating, work_hours)
               values (${org}, ${name}, ${start}, ${end}, 60, true, 8) returning id`)[0].id as string;
  posShift = await shift(`${E2E}Өдөр${ts}`, "08:00", "17:00");
  otherShift = await shift(`${E2E}Орой${ts}`, "14:00", "23:00");
  await sql`insert into position_shift_types (organization_id, position_id, shift_type_id) values (${org}, ${posId}, ${posShift})`;
  [{ id: userId }] = await sql`insert into users (organization_id, last_name, first_name, name, email, email_verified, is_active)
    values (${org}, ${lastName}, ${firstName}, ${`${lastName} ${firstName}`}, ${`e2e.${ts}@test.local`}, true, true) returning id` as unknown as [{ id: string }];
  [{ id: profileId }] = await sql`insert into employee_profiles (organization_id, user_id) values (${org}, ${userId}) returning id` as unknown as [{ id: string }];
});

test.afterAll(async () => {
  await sql`delete from schedule_entries where employee_id = ${profileId}`;
  if (createdSchedule) await sql`delete from monthly_schedules where id = ${createdSchedule}`;
  await sql`delete from employee_profiles where id = ${profileId}`;
  await sql`delete from users where id = ${userId}`;
  await sql`delete from positions where id = ${posId}`;
  await sql`delete from org_units where id = ${unitId}`;
  await sql`delete from shift_types where id in (${posShift}, ${otherShift})`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

async function openEditAppointment(page: Page) {
  await page.goto(`/hr/${userId}`);
  await page.getByRole("tab", { name: "Ажил эрхлэлт" }).click();
  await page.getByRole("button", { name: "Томилгоо засах" }).click();
  await expect(page.getByRole("dialog", { name: "Томилгоо засах" })).toBeVisible();
}

test("хавсран томилгоо дуусахад ижил нэгж дэх үндсэн нэгж хэвээр үлдэнэ", async ({ browser }) => {
  await addAppointment("undsen");
  const secondary = await addAppointment("havsran");
  await sql`insert into user_org_units (user_id, org_unit_id, position_id, is_primary, is_manager) values (${userId}, ${unitId}, ${posId}, true, true)`;
  const { ctx } = await openAs(browser, "admin.a");
  const res = await ctx.request.post(`/hr/${userId}`, {
    headers: { "Next-Action": actionId("src/server/actions/employee-employment.ts", "terminateEmployment"), "Content-Type": "text/plain;charset=UTF-8", Accept: "text/x-component" },
    data: JSON.stringify([profileId, { appointmentId: secondary, terminationType: "dismissed", endDate: "2026-02-01" }]),
  });
  expect(res.status()).toBe(200);
  await ctx.close();
  expect((await sql`select is_current from employee_appointments where id = ${secondary}`)[0].is_current).toBe(false);
  expect((await primaryUnit())?.org_unit_id).toBe(unitId);
});

test("цагийн таб: албан тушаалын цаг сонгогдсон, өөрчилж, буцааж болно", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(`/hr/${userId}`);
  await page.getByRole("tab", { name: "Цагийн хуваарь" }).click();
  await page.getByRole("button", { name: "Тохиргоо өөрчлөх" }).click();
  const select = page.locator("#shiftTypeId");
  await expect(select.locator("option:checked")).toContainText(`${E2E}Өдөр${ts}`);
  await expect(select.locator("option:checked")).toContainText("албан тушаалын цаг");
  const saved = async () => (await sql`select shift_type_id from employee_shift_settings where employee_id = ${profileId}`)[0];

  await select.selectOption(otherShift);
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect.poll(async () => (await saved())?.shift_type_id).toBe(otherShift);
  await expect(page.getByText("Хувийн тохиргоо", { exact: true })).toBeVisible(); // source badge

  // back to the position's shift: stored as "no override", so a later position change is followed
  await page.getByRole("button", { name: "Тохиргоо өөрчлөх" }).click();
  await select.selectOption("");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("Албан тушаалын default")).toBeVisible();
  await expect.poll(async () => (await saved()).shift_type_id).toBeNull();
  await ctx.close();
});

test("тайлан: ажилтны нэрээр хайхад хүснэгт, нийт дүн шүүгдэнэ", async ({ browser }) => {
  const [y, m] = [now.getFullYear(), now.getMonth() + 1];
  let [s] = await sql`select id from monthly_schedules where organization_id = ${org} and year = ${y} and month = ${m} limit 1`;
  if (!s) {
    [s] = await sql`insert into monthly_schedules (organization_id, year, month) values (${org}, ${y}, ${m}) returning id`;
    createdSchedule = s.id;
  }
  await sql`insert into schedule_entries (organization_id, schedule_id, employee_id, work_date, shift_type_id) values (${org}, ${s.id}, ${profileId}, ${month1}, ${posShift})`;
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/work-schedule?tab=report");
  const search = page.getByRole("searchbox", { name: "Ажилтны нэрээр хайх" });
  const rows = page.locator("tbody tr");
  await expect(rows.filter({ hasText: firstName })).toHaveCount(1);
  await search.fill(`${firstName} ${lastName}`.toUpperCase());
  await expect(rows).toHaveCount(1);
  await search.fill("ийм-хүн-байхгүй");
  await expect(page.getByText("Ийм нэртэй ажилтан олдсонгүй.")).toBeVisible();

  await page.getByRole("button", { name: "Ажилтан × сар" }).click();
  await search.fill(lastName);
  await expect(rows).toHaveCount(1);
  await expect(page.locator("tfoot")).toContainText("Нийт (1)");
  await ctx.close();
});

test("үндсэн томилгоогүй хүнд түр орлон өгөхөд анхааруулж, «Хүний оронд түр» болгоно", async ({ browser }) => {
  await sql`delete from employee_appointments where employee_id = ${profileId}`;
  await sql`delete from user_org_units where user_id = ${userId}`;
  const apt = await addAppointment("tur_orlon");
  const subtype = async () => (await sql`select appointment_subtype from employee_appointments where id = ${apt}`)[0].appointment_subtype;
  const { ctx, page } = await openAs(browser, "admin.a");
  await openEditAppointment(page);
  await page.getByRole("button", { name: "Хадгалах", exact: true }).click();
  const warn = page.getByRole("dialog", { name: "Үндсэн томилгоо алга" });
  await expect(warn).toBeVisible();
  await warn.getByRole("button", { name: "Хэвээр хадгалах" }).click();
  await expect(page.getByText("Засварлалт хадгалагдлаа.")).toBeVisible();
  expect(await subtype()).toBe("tur_orlon");
  expect(await primaryUnit()).toBeNull();

  await openEditAppointment(page);
  await page.getByRole("button", { name: "Хадгалах", exact: true }).click();
  await warn.getByRole("button", { name: "«Хүний оронд түр» болгож хадгалах" }).click();
  await expect.poll(subtype).toBe("hunii_oron_tur");
  await expect.poll(async () => (await primaryUnit())?.org_unit_id).toBe(unitId);
  await ctx.close();
});
