import { test, expect } from "@playwright/test";
import { qrToken, currentWindow } from "../../../../src/lib/attendance/qr-token";
import { openAs, connect, orgAId, runStart, cleanSideEffects, type Sql } from "./_db";

// MP-01: web check-in from the dashboard card, «Миний ирц» month table, module off → card hidden + /module-disabled.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
let org = "";
let empId = "";
let hadSettings = false;

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  const [emp] = await sql`select id from users where email = 'emp1.a@test.local'`;
  empId = emp.id;
  hadSettings = (await sql`select 1 from attendance_settings where organization_id = ${org}`).length > 0;
  if (hadSettings) await sql`update attendance_settings set qr_only = false, method_web = true where organization_id = ${org}`;
  await sql`delete from attendance_punches where user_id = ${empId}`;
  await sql`delete from organization_modules where organization_id = ${org} and module_key = 'attendance'`;
});

test.afterAll(async () => {
  await sql`delete from attendance_punches where user_id = ${empId}`;
  await sql`delete from organization_modules where organization_id = ${org} and module_key = 'attendance'`;
  if (!hadSettings) await sql`delete from attendance_settings where organization_id = ${org}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("ажилтан dashboard дээр «Ирлээ» дарахад цаг харагдана", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/dashboard");
  const card = page.getByTestId("attendance-card");
  await expect(card).toBeVisible();
  await expect(page.getByTestId("attendance-first-in")).toHaveText("—");
  await card.getByRole("button", { name: "Ирлээ" }).click();
  await expect(page.getByTestId("attendance-first-in")).toHaveText(/^\d{2}:\d{2}$/);
  await expect(card.getByRole("button", { name: "Явлаа" })).toBeVisible();
  await ctx.close();
});

test("/attendance сарын хүснэгт нээгдэнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/attendance");
  await expect(page.getByRole("heading", { name: "Ирц", exact: true })).toBeVisible();
  await expect(page.getByTestId("attendance-month")).toHaveText(/^\d{4}-\d{2}$/);
  await expect(page.getByTestId("attendance-totals")).toBeVisible();
  await expect(page.getByRole("row").filter({ hasText: /Ирсэн|Хоцорсон|Явсан цаггүй/ }).first()).toBeVisible();
  await ctx.close();
});

test("kiosk: attendance:kiosk эрхтэй хүнд QR харагдана, ажилтан /forbidden руу", async ({ browser }) => {
  const a = await openAs(browser, "admin.a");
  await a.page.goto("/attendance/kiosk");
  await expect(a.page.getByTestId("kiosk-qr").locator("svg")).toBeVisible();
  await expect(a.page.getByText("Утасныхаа камераар уншуулна уу")).toBeVisible();
  await a.ctx.close();
  const e = await openAs(browser, "emp1.a");
  await e.page.goto("/attendance/kiosk");
  await expect(e.page).toHaveURL(/\/forbidden$/);
  await e.ctx.close();
});

test("QR: хүчинтэй токен бүртгэнэ, хугацаа дууссан татгалзана", async ({ browser }) => {
  await sql`delete from attendance_punches where user_id = ${empId}`;
  await sql`update attendance_settings set method_qr = true where organization_id = ${org}`;
  const [{ qr_secret: secret }] = await sql`select qr_secret from attendance_settings where organization_id = ${org}`;
  const { ctx, page } = await openAs(browser, "emp1.a");
  const good = qrToken(secret, org, currentWindow(new Date()));
  await page.goto(`/attendance/qr?o=${org}&t=${good}`);
  await expect(page.getByTestId("qr-result")).toContainText(/Бүртгэгдлээ \d{2}:\d{2}/);
  await sql`delete from attendance_punches where user_id = ${empId}`;
  const old = qrToken(secret, org, currentWindow(new Date()) - 5);
  await page.goto(`/attendance/qr?o=${org}&t=${old}`);
  await expect(page.getByTestId("qr-result")).toContainText("QR кодын хугацаа дууссан, дахин уншуулна уу");
  await ctx.close();
});

test("модуль унтраалттай бол карт байхгүй, /attendance → /module-disabled", async ({ browser }) => {
  await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, 'attendance', false)`;
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Хяналтын самбар" })).toBeVisible();
  await expect(page.getByTestId("attendance-card")).toHaveCount(0);
  await page.goto("/attendance");
  await expect(page).toHaveURL(/\/module-disabled$/);
  await ctx.close();
});
