import { test, expect, type Page } from "@playwright/test";
import { openAs, connect, orgAId, runStart, cleanSideEffects, stamp, type Sql } from "./_db";

// MP-22: hidden report with a photo → investigator, injury, action → done → verified by another person → closed; what each role's HTML holds; summary, Excel; phone width.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
let org = "";
let unit = "";
let role = "";
let url = "";
let photo = "";
const place = stamp();
const INJURED = "Гэмтсэн-Нууц", INJURY = "Хугарал-нууц";
const HEALTH = new RegExp(`${INJURED}|${INJURY}`);
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
const userId = async (who: string) => (await sql`select id from users where email like ${who + "@%"}`)[0].id as string;
const nameOf = async (who: string) => { const [u] = await sql`select last_name, first_name from users where email like ${who + "@%"}`; return [u.last_name, u.first_name].filter(Boolean).join(" "); };

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  await sql`delete from organization_modules where organization_id = ${org} and module_key = 'safety'`;
  // A unit of its own with manager.a as its hse:manage:unit holder
  [{ id: unit }] = await sql`insert into org_units (organization_id, name) values (${org}, ${place + " нэгж"}) returning id` as unknown as [{ id: string }];
  const manager = await userId("manager.a");
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary) values (${manager}, ${unit}, false)`;
  [{ id: role }] = await sql`insert into roles (organization_id, name) values (${org}, ${place + " дүр"}) returning id` as unknown as [{ id: string }];
  await sql`insert into role_permissions (role_id, permission_id) select ${role}, id from permissions where key = 'hse:manage:unit'`;
  await sql`insert into user_roles (user_id, role_id) values (${manager}, ${role})`;
});

test.afterAll(async () => {
  await sql`delete from uploads where module = 'safety' and created_at >= ${since} and organization_id = ${org}`;
  await sql`delete from hse_reports where location like ${place + "%"}`;
  if (role) {
    await sql`delete from user_roles where role_id = ${role}`;
    await sql`delete from role_permissions where role_id = ${role}`;
    await sql`delete from roles where id = ${role}`;
  }
  if (unit) {
    await sql`delete from user_org_units where org_unit_id = ${unit}`;
    await sql`delete from org_units where id = ${unit}`;
  }
  await cleanSideEffects(sql, since);
  await sql.end();
});

async function pick(page: Page, field: string, option: string) {
  await page.locator(field).click();
  await page.getByRole("combobox", { name: /хайх/ }).fill(option);
  await page.getByRole("option", { name: option }).first().click();
}

test("ажилтан утаснаас нэрээ нууцалж, зурагтай мэдээлнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/safety/new");
  await page.getByRole("button", { name: "Мэдээлэх" }).click();
  await expect(page.locator("#safety-location-error")).toBeVisible();
  await expect(page.locator("#safety-description-error")).toBeVisible();
  await page.selectOption("#safety-kind", "accident");
  await page.selectOption("#safety-severity", "critical");
  await page.fill("#safety-location", place);
  await page.fill("#safety-date", "2026-12-01");
  await page.fill("#safety-time", "09:30");
  await pick(page, "#safety-unit", `${place} нэгж`);
  await page.fill("#safety-description", "Хаалтгүй нүхэнд унасан.");
  await page.getByTestId("photo-input").setInputFiles({ name: "IMG_1.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByTestId("picked-photos").getByRole("img")).toHaveCount(1);
  await page.getByLabel("Миний нэрийг нууцлах").check();
  await page.getByRole("button", { name: "Мэдээлэх" }).click();
  await page.waitForURL(/\/safety\/[0-9a-f-]{36}$/);
  url = new URL(page.url()).pathname;
  await expect(page.getByText("(бусдад нууцалсан)")).toBeVisible();
  await expect(page.getByTestId("accident-steps")).toHaveCount(0); // the employer's duties, not the reporter's
  photo = (await page.getByRole("img", { name: /Мэдээллийн зураг 1/ }).getAttribute("src"))!;
  const file = await page.request.get(photo);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-type"]).toBe("image/jpeg"); // redrawn in the browser: no EXIF
  const [p] = await sql`select file_url from hse_photos where id = ${photo.split("/").pop()!}`;
  expect((await page.request.get(p.file_url)).status()).toBeGreaterThanOrEqual(403); // never by the raw path
  await ctx.close();
});

test("админ судлагч томилж, гэмтэл, арга хэмжээ бүртгэнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/safety?tab=open");
  await page.getByRole("link", { name: place }).filter({ visible: true }).click();
  await expect(page.getByTestId("safety-injuries")).toBeVisible();
  await expect(page.getByTestId("accident-steps")).toContainText("2026-12-03 09:30");
  await expect(page.getByRole("button", { name: "Үндэслэлгүй" })).toHaveCount(0); // an accident is never waved away
  await pick(page, "#assess-investigator", await nameOf("admin.a"));
  await page.getByTestId("safety-assess").getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByTestId("safety-history")).toContainText(`судлах хариуцагч: ${await nameOf("admin.a")}`);
  await page.fill("#injury-name", INJURED);
  await page.selectOption("#injury-degree", "severe");
  await page.fill("#injury-description", INJURY);
  await page.fill("#injury-days", "5");
  await page.getByRole("button", { name: "Осолдогч бүртгэх" }).click();
  await expect(page.getByTestId("safety-injuries").getByRole("listitem")).toContainText(INJURED);
  await page.fill("#action-title", "Нүхийг таглах");
  await pick(page, "#action-assignee", await nameOf("emp1.a"));
  await page.fill("#action-due", "2099-01-01");
  await page.getByRole("button", { name: "Арга хэмжээ нэмэх" }).click();
  await expect(page.getByTestId("safety-actions")).toContainText("Нүхийг таглах");
  await expect(page.getByRole("button", { name: "Мэдээллийг хаах" })).toHaveCount(0); // an unfinished action
  await ctx.close();
});

test("нууцалсан нэр, гэмтлийн мэдээлэл эрхгүй хүний HTML, мэдэгдэл, аудит лог-д байхгүй", async ({ browser }) => {
  const [reporter, reporterName] = [await userId("hr.a"), await nameOf("hr.a")];
  for (const [who, health] of [["admin.a", true], ["manager.a", false]] as const) {
    const { ctx, page } = await openAs(browser, who);
    await page.goto(url);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(place);
    const main = await page.locator("main").innerText();
    expect(main, who).toContain("Нэрээ нууцалсан");
    expect(main, who).not.toContain(reporterName);
    expect(HEALTH.test(await (await page.request.get(url)).text()), who).toBe(health);
    await ctx.close();
  }
  // Without the employee picker the reporter is nowhere in the whole document
  const m = await openAs(browser, "manager.a");
  for (const path of ["/safety?tab=open", "/safety?tab=all", "/safety/report"]) {
    const html = await (await m.page.request.get(path)).text();
    expect(html, path).not.toContain(reporter);
    expect(html, path).not.toMatch(HEALTH);
  }
  await m.ctx.close();
  // The action's assignee sees the report and the action only
  const q = await openAs(browser, "emp1.a");
  const own = await (await q.page.request.get(url)).text();
  expect(own).toContain("Нүхийг таглах");
  expect(own).not.toMatch(HEALTH);
  expect(own).not.toContain(reporter);
  await q.ctx.close();
  const b = await openAs(browser, "admin.b");
  expect(await (await b.page.request.get(url)).text()).not.toContain(place);
  expect((await b.page.request.get(photo)).status()).toBe(404);
  await b.ctx.close();

  await expect.poll(async () => (await sql`select count(*)::int as n from audit_logs where action like 'hse.%' and created_at >= ${since}`)[0].n).toBeGreaterThanOrEqual(4);
  const rows = await sql`select title || body as t from notifications where type = 'safety' and created_at >= ${since}
    union all select summary || coalesce(metadata::text, '') || coalesce(actor_name, '') || coalesce(actor_user_id::text, '') from audit_logs where action like 'hse.%' and created_at >= ${since}`;
  const text = rows.map((r) => r.t).join("\n");
  expect(text).toContain("ЯАРАЛТАЙ: үйлдвэрлэлийн осол");
  expect(text).not.toMatch(HEALTH);
  expect(text).not.toContain(reporterName);
  expect(text).not.toContain(reporter);
});

test("хариуцагч хийж, судлагч баталгаажуулж, дүгнэлт бичээд хаана", async ({ browser }) => {
  const q = await openAs(browser, "emp1.a");
  await q.page.goto(url);
  await q.page.getByLabel(/Юу хийсэн бэ/).fill("Таглаж, хашаа тавьсан.");
  await q.page.getByTestId("photo-input").setInputFiles({ name: "done.png", mimeType: "image/png", buffer: PNG });
  await expect(q.page.getByTestId("picked-photos").getByRole("img")).toHaveCount(1);
  await q.page.getByRole("button", { name: "Хийсэн", exact: true }).click();
  await expect(q.page.getByText("Өөр хүн шалгаж, баталгаажуулахыг хүлээж байна.")).toBeVisible();
  await expect(q.page.getByRole("button", { name: "Баталгаажуулах" })).toHaveCount(0);
  await q.ctx.close();

  const h = await openAs(browser, "admin.a");
  await h.page.goto("/safety?tab=investigating");
  await h.page.getByRole("link", { name: place }).filter({ visible: true }).click();
  await h.page.getByRole("button", { name: "Буцаах" }).click();
  const dialog = h.page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Буцаах" }).click();
  await expect(dialog.locator("#action-reason-error")).toBeVisible(); // a reason is required
  await dialog.getByRole("button", { name: "Болих" }).click();
  await h.page.getByRole("button", { name: "Баталгаажуулах" }).click();
  await dialog.getByRole("button", { name: "Баталгаажуулах" }).click();
  await expect(h.page.getByTestId("safety-actions")).toContainText("Баталгаажсан");
  await h.page.fill("#safety-findings", "Нүх хаалтгүй байсан.");
  await h.page.getByRole("button", { name: "Дүгнэлт хадгалах" }).click();
  await expect(h.page.getByTestId("safety-history")).toContainText("Шалтгаан, дүгнэлт бичсэн");
  await h.ctx.close();

  const a = await openAs(browser, "admin.a");
  await a.page.goto(url);
  await a.page.getByRole("button", { name: "Мэдээллийг хаах" }).click();
  await a.page.getByRole("dialog").getByRole("button", { name: "Мэдээллийг хаах" }).click();
  await expect(a.page.getByTestId("safety-buttons")).toHaveCount(0);
  expect((await sql`select status from hse_reports where location = ${place}`)[0].status).toBe("closed");
  await a.page.goto("/safety/report");
  await expect(a.page.getByRole("row").filter({ hasText: `${place} нэгж` })).toBeVisible();
  const xlsx = await a.page.request.get("/api/safety/export");
  expect(xlsx.status()).toBe(200);
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");
  await a.ctx.close();
  const e = await openAs(browser, "hr.a");
  expect((await e.page.request.get("/api/safety/export")).status()).toBe(404);
  await e.page.goto("/safety/report");
  await expect(e.page.getByTestId("safety-totals")).toHaveCount(0);
  await e.ctx.close();
});

test("дашбордын мэдэгдэл; утасны өргөнд хэвтээ гүйхгүй; модуль унтраахад хаагдана", async ({ browser }) => {
  await sql`update hse_reports set status = 'action_required' where location = ${place}`; // every form is open
  await sql`update hse_actions set status = 'open', due_date = '2020-01-01' where report_id = ${url.split("/").pop()!}`;
  const q = await openAs(browser, "emp1.a");
  await q.page.goto("/safety?tab=tasks");
  await expect(q.page.getByTestId("safety-tasks")).toContainText("Хугацаа хэтэрсэн");
  await q.ctx.close();
  await sql`update hse_actions set assignee_id = ${await userId("admin.a")}, verified_by = null where report_id = ${url.split("/").pop()!}`;
  const a = await openAs(browser, "admin.a");
  await a.page.setViewportSize({ width: 375, height: 812 });
  await a.page.goto("/dashboard");
  await expect(a.page.getByTestId("my-inbox").getByRole("link", { name: /ХАБЭА/ })).toContainText("Хугацаа хэтэрсэн 1");
  await expect(a.page.getByTestId("safety-to-do")).toBeHidden(); // the desktop notice
  for (const path of [url, "/safety", "/safety?tab=tasks", "/safety?tab=all", "/safety/new", "/safety/report"]) {
    await a.page.goto(path);
    await expect(a.page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await a.page.evaluate(() => { const m = document.querySelector("main") ?? document.documentElement; return m.scrollWidth - m.clientWidth; }), path).toBeLessThanOrEqual(1);
  }
  await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, 'safety', false)`;
  try {
    await a.page.goto("/safety");
    await expect(a.page).toHaveURL(/\/module-disabled/);
    expect((await a.page.request.get(photo)).status()).toBe(404);
  } finally {
    await sql`delete from organization_modules where organization_id = ${org} and module_key = 'safety'`;
  }
  await a.ctx.close();
});
