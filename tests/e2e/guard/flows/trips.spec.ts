import { test, expect } from "@playwright/test";
import { openAs, connect, orgAId, runStart, cleanSideEffects, stamp, type Sql } from "./_db";

// MP-17: request → approval → «Томилолттой» in attendance → report with a file; strangers get 404; phone width.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
let org = "";
let hadSettings = false;
let url = "";
let fileHref = "";
const place = stamp();
const ubToday = () => new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 10);

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  hadSettings = (await sql`select 1 from attendance_settings where organization_id = ${org}`).length > 0;
  await sql`delete from organization_modules where organization_id = ${org} and module_key in ('trips','attendance')`;
});

test.afterAll(async () => {
  await sql`delete from uploads where module = 'trips' and created_at >= ${since} and organization_id = ${org}`;
  await sql`delete from business_trips where destination like ${place + "%"}`;
  if (!hadSettings) await sql`delete from attendance_settings where organization_id = ${org}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("ажилтан хүсэлт гаргана: хоосон талбар алдаа, өөрөө сонгогдсон байна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/trips/new");
  await expect(page.getByTestId("trip-members-chosen").getByRole("listitem")).toHaveCount(1);
  await page.getByRole("button", { name: "Хүсэлт илгээх" }).click();
  await expect(page.locator("#trip-destination-error")).toBeVisible();
  await page.fill("#trip-destination", place);
  await page.fill("#trip-purpose", "Салбарын шалгалт");
  await page.locator("#trip-cost").pressSequentially("1500000");
  await expect(page.locator("#trip-cost")).toHaveValue("1,500,000");
  await page.getByRole("button", { name: "Хүсэлт илгээх" }).click();
  await page.waitForURL(/\/trips\/[0-9a-f-]{36}$/);
  url = new URL(page.url()).pathname;
  await expect(page.getByText("Хүлээгдэж буй").first()).toBeVisible();
  await expect(page.getByText("1,500,000 ₮")).toBeVisible();
  await expect(page.getByTestId("trip-reviewers")).toContainText("батлах эрхтэй:");
  await expect(page.getByRole("button", { name: "Батлах" })).toHaveCount(0);
  await ctx.close();
});

test("оролцоогүй ажилтан болон өөр байгууллага нээж чадахгүй", async ({ browser }) => {
  for (const who of ["hr.a", "admin.b"]) {
    const { ctx, page } = await openAs(browser, who);
    await page.goto(url);
    await expect(page.getByText(place)).toHaveCount(0);
    await ctx.close();
  }
});

test("админ батлахад ирцэд «Томилолттой» болно", async ({ browser }) => {
  const a = await openAs(browser, "admin.a");
  await a.page.goto("/trips?tab=review");
  await a.page.getByRole("link", { name: place }).filter({ visible: true }).click();
  await a.page.getByRole("button", { name: "Татгалзах" }).click();
  const dialog = a.page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Татгалзах" }).click();
  await expect(dialog.getByText("Шалтгаанаа бичнэ үү.")).toBeVisible(); // stays open
  await dialog.getByRole("button", { name: "Буцах" }).click();
  await a.page.getByTestId("trip-actions").getByRole("button", { name: "Батлах" }).click();
  await a.page.getByRole("dialog").getByRole("button", { name: "Батлах" }).click();
  await expect(a.page.getByText("Батлагдсан", { exact: true }).first()).toBeVisible();
  await a.ctx.close();

  // The run may fall on a weekend or holiday, when the day stays a day off
  const [day] = await sql`select extract(isodow from ${ubToday()}::date)::int as dow, exists(select 1 from public_holidays where organization_id = ${org} and holiday_date = ${ubToday()}) as holiday`;
  const e = await openAs(browser, "emp1.a");
  await e.page.goto("/attendance");
  await expect(e.page.getByTestId("attendance-totals")).toBeVisible();
  if (day.dow <= 5 && !day.holiday) await expect(e.page.getByRole("row").filter({ hasText: "Томилолттой" }).first()).toBeVisible();
  await e.ctx.close();
});

test("батлах эрхтэй хүн өөрийн хүсэлтээ өөрөө батална", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/trips/new");
  await page.fill("#trip-destination", `${place} admin`);
  await page.fill("#trip-purpose", "Уулзалт");
  await page.getByRole("button", { name: "Хүсэлт илгээх" }).click();
  await page.waitForURL(/\/trips\/[0-9a-f-]{36}$/);
  await page.goto("/trips?tab=review");
  await page.getByRole("link", { name: `${place} admin` }).filter({ visible: true }).click();
  await page.getByTestId("trip-actions").getByRole("button", { name: "Батлах" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Батлах" }).click();
  await expect(page.getByText("Батлагдсан", { exact: true }).first()).toBeVisible();
  await ctx.close();
});

test("ажилтан хавсралттай тайлан илгээнэ, файл зөвхөн оролцогчдод нээгдэнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto(url);
  const form = page.getByTestId("trip-report-form");
  await form.locator("input[type=file]").setInputFiles({ name: "тайлан.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });
  await expect(form.getByText("тайлан.pdf", { exact: true })).toBeVisible();
  await page.fill("#trip-report-text", "Шалгалт дууссан");
  await form.getByRole("button", { name: "Тайлан илгээх" }).click();
  const link = page.getByTestId("trip-report").getByRole("link", { name: "тайлан.pdf" });
  await expect(link).toBeVisible();
  fileHref = (await link.getAttribute("href"))!;
  const own = await page.request.get(fileHref);
  expect(own.status()).toBe(200);
  expect(own.headers()["content-disposition"]).toContain("attachment");
  const [f] = await sql`select file_url from business_trip_attachments where id = ${fileHref.split("/").pop()!}`;
  expect((await page.request.get(f.file_url)).status()).toBeGreaterThanOrEqual(403); // never by the raw path
  await ctx.close();
  for (const who of ["hr.a", "admin.b"]) {
    const o = await openAs(browser, who);
    expect((await o.page.request.get(fileHref)).status()).toBe(404);
    await o.ctx.close();
  }
});

test("утасны өргөнд дэлгэрэнгүй хуудас хэвтээ гүйхгүй; модуль унтраахад хаагдана", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.setViewportSize({ width: 375, height: 812 });
  for (const path of [url, "/trips"]) {
    await page.goto(path);
    await expect(page.getByText(place).filter({ visible: true }).first()).toBeVisible();
    expect(await page.evaluate(() => { const m = document.querySelector("main") ?? document.documentElement; return m.scrollWidth - m.clientWidth; })).toBeLessThanOrEqual(1);
  }
  await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, 'trips', false)`;
  try {
    await page.goto("/trips");
    await expect(page).toHaveURL(/\/module-disabled/);
    expect((await page.request.get(fileHref)).status()).toBe(404);
  } finally {
    await sql`delete from organization_modules where organization_id = ${org} and module_key = 'trips'`;
  }
  await ctx.close();
});
