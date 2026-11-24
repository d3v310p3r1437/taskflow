import { test, expect, type Page } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const tag = `${E2E}${Date.now()}`;
const reasonReject = `${tag} татгалзах`;
const reasonApprove = `${tag} батлах`;

test.describe.configure({ mode: "serial" });

/** A Monday ~4 months ahead (local yyyy-MM-dd), so the dates never fall into the past. */
function futureMonday(weeksExtra = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + 120 + weeksExtra * 7);
  d.setDate(d.getDate() + ((8 - d.getDay()) % 7));
  const p2 = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from annual_leave_requests where reason like ${E2E + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

async function request(page: Page, startDate: string, reason: string) {
  await page.goto("/leave");
  await page.getByRole("button", { name: "Амралт хүсэх" }).first().click();
  const dlg = page.getByRole("dialog");
  await dlg.locator('input[type="date"]').first().fill(startDate);
  await dlg.locator('input[type="number"]').fill("2");
  await dlg.getByPlaceholder("Амрах шалтгаанаа бичнэ үү...").fill(reason);
  await dlg.getByRole("button", { name: "Илгээх" }).click();
}

test("leave: emp1.a ээлжийн амралт хүснэ (2 хүсэлт)", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await request(page, futureMonday(), reasonReject);
  await expect(page.getByText("Амралтын хүсэлт амжилттай илгээгдлээ.")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await request(page, futureMonday(1), reasonApprove);
  await expect(page.getByText("Амралтын хүсэлт амжилттай илгээгдлээ.")).toBeVisible();
  await expect(page.getByRole("cell", { name: reasonApprove })).toBeVisible();
  await ctx.close();
});

test("leave: hr.a нэгийг татгалзаж, нөгөөг батална", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto("/leave?tab=requests");
  const rejectRow = page.getByRole("row").filter({ hasText: reasonReject });
  await expect(rejectRow).toBeVisible();
  await rejectRow.getByRole("button", { name: "Татгалзах" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByPlaceholder("Шалтгаанаа оруулна уу...").fill("E2E·Тохирохгүй");
  await dlg.getByRole("button", { name: "Татгалзах" }).click();
  await expect(page.getByText("Хүсэлт татгалзагдлаа.")).toBeVisible();

  const approveRow = page.getByRole("row").filter({ hasText: reasonApprove });
  await approveRow.getByRole("button", { name: "Зөвшөөрөх" }).click();
  await expect(page.getByText("Амралтын хүсэлт зөвшөөрөгдлөө.")).toBeVisible();

  const [rej] = await sql`select status from annual_leave_requests where reason = ${reasonReject}`;
  const [app] = await sql`select status from annual_leave_requests where reason = ${reasonApprove}`;
  expect(rej.status).toBe("rejected");
  expect(app.status).toBe("approved");
  await ctx.close();
});
