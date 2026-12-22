import { test, expect } from "@playwright/test";
import ExcelJS from "exceljs";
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
  await sql`delete from attendance_corrections where user_id = ${empId}`;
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

test("/attendance хуудаснаас «Ирлээ» дарахад карт, сарын хүснэгт хоёул шинэчлэгдэнэ", async ({ browser }) => {
  await sql`delete from attendance_punches where user_id = ${empId}`;
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/attendance");
  const card = page.getByTestId("attendance-card");
  await expect(page.getByTestId("attendance-first-in")).toHaveText("—");
  await expect(card.getByRole("link", { name: "Сарын ирц" })).toHaveCount(0);
  await card.getByRole("button", { name: "Ирлээ" }).click();
  await expect(page.getByTestId("attendance-first-in")).toHaveText(/^\d{2}:\d{2}$/);
  await expect(card.getByRole("button", { name: "Явлаа" })).toBeVisible();
  const time = await page.getByTestId("attendance-first-in").innerText();
  await expect(page.getByRole("row").filter({ hasText: time }).first()).toBeVisible();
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

test("менежер /attendance/report-оос табель харж Excel татна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/attendance/report");
  await expect(page.getByRole("heading", { name: "Ирцийн табель" })).toBeVisible();
  await expect(page.getByTestId("timesheet-table")).toBeVisible();
  await expect(page.getByTestId("timesheet-row").first()).toBeVisible();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByTestId("timesheet-export").click()]);
  expect(download.suggestedFilename()).toMatch(/^attendance-\d{4}-\d{2}\.xlsx$/);
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile((await download.path())!);
  const ws = wb.worksheets[0];
  expect(ws.getRow(1).getCell(2).value).toBe("Ажилтан");
  expect(ws.rowCount).toBeGreaterThan(1);
  // row click → employee month detail
  await page.getByTestId("timesheet-row").first().getByRole("link").first().click();
  await expect(page).toHaveURL(/\/attendance\/report\/[0-9a-f-]{36}/);
  await expect(page.getByTestId("attendance-month")).toHaveText(/^\d{4}-\d{2}$/);
  await ctx.close();
  const e = await openAs(browser, "emp1.a");
  await e.page.goto("/attendance/report");
  await expect(e.page).toHaveURL(/\/forbidden$/);
  const res = await e.page.request.get("/api/attendance/export?month=2031-03");
  expect(res.status()).toBe(403);
  await e.ctx.close();
});

test("засварын хүсэлт: ажилтан илгээж, менежер батална", async ({ browser }) => {
  await sql`delete from attendance_corrections where user_id = ${empId}`;
  await sql`delete from attendance_punches where user_id = ${empId}`;
  const e = await openAs(browser, "emp1.a");
  await e.page.goto("/attendance/corrections");
  const form = e.page.getByTestId("correction-form");
  // yesterday (UB): a same-day 18:00 would be a future time before 18:00 and is rejected
  const yesterday = new Date(Date.now() + 8 * 3600_000 - 24 * 3600_000).toISOString().slice(0, 10);
  await form.getByLabel("Огноо").fill(yesterday);
  await form.getByLabel("Ирсэн цаг", { exact: true }).fill("09:00");
  await form.getByLabel("Явсан цаг", { exact: true }).fill("18:00");
  await form.getByLabel("Шалтгаан").fill("E2E·засвар");
  await form.getByRole("button", { name: "Хүсэлт илгээх" }).click();
  await expect(e.page.getByRole("row").filter({ hasText: "E2E·засвар" })).toContainText("Хүлээгдэж буй");
  await e.ctx.close();

  const a = await openAs(browser, "admin.a");
  await a.page.goto("/attendance/corrections");
  const row = a.page.getByTestId("corrections-review").getByRole("row").filter({ hasText: "E2E·засвар" });
  await row.getByRole("button", { name: "Батлах" }).click();
  await a.page.getByRole("button", { name: "Батлах", exact: true }).last().click();
  await expect(a.page.getByText("Баталлаа.")).toBeVisible();
  await expect(a.page.getByTestId("corrections-review").getByRole("row").filter({ hasText: "E2E·засвар" })).toHaveCount(0);
  await a.ctx.close();
  const [c] = await sql`select status from attendance_corrections where user_id = ${empId} and reason = 'E2E·засвар'`;
  expect(c.status).toBe("approved");
});

test("модуль унтраалттай бол карт байхгүй, /attendance → /module-disabled", async ({ browser }) => {
  await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, 'attendance', false)`;
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Хяналтын самбар" })).toBeVisible();
  await expect(page.getByTestId("attendance-card")).toHaveCount(0);
  await page.goto("/attendance");
  await expect(page).toHaveURL(/\/module-disabled$/);
  expect((await page.request.get("/api/attendance/export?month=2031-03")).status()).toBe(404);
  await ctx.close();
});
