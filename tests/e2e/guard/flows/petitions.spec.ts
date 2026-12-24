import { test, expect, type Page } from "@playwright/test";
import { openAs, connect, orgAId, runStart, cleanSideEffects, stamp, type Sql } from "./_db";

// MP-19: deadline setting → register with a scan → assign → answer → close; citizen data never reaches others' HTML; report, Excel; phone width.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
let org = "";
let unit = "";
let role = "";
let url = "";
let fileHref = "";
let savedSettings: Record<string, unknown>[] = [];
const title = stamp();
const PHONE = "99554433", CITIZEN = "Иргэн-Нууцлаг", ADDRESS = "Нууц-хаяг-17";
const SECRET = new RegExp([PHONE, CITIZEN, ADDRESS].join("|"));
const userId = async (who: string) => (await sql`select id from users where email like ${who + "@%"}`)[0].id as string;

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  await sql`delete from organization_modules where organization_id = ${org} and module_key = 'petitions'`;
  savedSettings = await sql`select * from petition_settings where organization_id = ${org}`;
  await sql`delete from petition_settings where organization_id = ${org}`;
  // A unit of its own with emp1.a inside and manager.a as its petition:manage:unit holder
  [{ id: unit }] = await sql`insert into org_units (organization_id, name) values (${org}, ${title + " нэгж"}) returning id` as unknown as [{ id: string }];
  const [emp, manager] = [await userId("emp1.a"), await userId("manager.a")];
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary) values (${emp}, ${unit}, false), (${manager}, ${unit}, false)`;
  [{ id: role }] = await sql`insert into roles (organization_id, name) values (${org}, ${title + " дүр"}) returning id` as unknown as [{ id: string }];
  await sql`insert into role_permissions (role_id, permission_id) select ${role}, id from permissions where key = 'petition:manage:unit'`;
  await sql`insert into user_roles (user_id, role_id) values (${manager}, ${role})`;
});

test.afterAll(async () => {
  await sql`delete from uploads where module = 'petitions' and created_at >= ${since} and organization_id = ${org}`;
  await sql`delete from petitions where subject like ${title + "%"}`;
  await sql`delete from petition_topics where name like ${title + "%"}`;
  await sql`delete from petition_settings where organization_id = ${org}`;
  for (const r of savedSettings) await sql`insert into petition_settings ${sql(r)}`;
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
  await page.getByRole("button", { name: field, exact: true }).click();
  await page.getByRole("combobox", { name: /хайх/ }).fill(option);
  await page.getByRole("option", { name: option }).first().click();
}
const nameOf = async (who: string) => { const [u] = await sql`select last_name, first_name from users where email like ${who + "@%"}`; return [u.last_name, u.first_name].filter(Boolean).join(" "); };

test("админ хугацаа, сэдэв тохируулж, өргөдөл бүртгэж хуваарилна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/petitions/new");
  await expect(page.locator("#petition-due")).toBeVisible(); // no setting yet: typed by hand
  await page.getByRole("button", { name: "Бүртгэх" }).click();
  await expect(page.locator("#petition-subject-error")).toBeVisible();
  await expect(page.locator("#petition-due-error")).toBeVisible();

  await page.goto("/petitions/settings");
  await page.fill("#petition-due-days", "30");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("Тохиргоог хадгаллаа.")).toBeVisible();
  await page.fill("#petition-topic-name", `${title} сэдэв`);
  await page.getByRole("button", { name: "Нэмэх", exact: true }).click();
  await expect(page.getByTestId("petition-topics").getByText(`${title} сэдэв`, { exact: true })).toBeVisible();

  await page.goto("/petitions/new");
  await expect(page.getByTestId("petition-deadline")).toContainText("30 хоног");
  await page.selectOption("#petition-kind", "complaint");
  await page.selectOption("#petition-topic", { label: `${title} сэдэв` });
  await page.fill("#petition-subject", title);
  await page.fill("#petition-body", "Автобус хуваариасаа хоцорсон.");
  await pick(page, "Дурдсан ажилтан", await nameOf("quiz.a"));
  await page.fill("#petition-citizen", CITIZEN);
  await page.fill("#petition-phone", PHONE);
  await page.fill("#petition-address", ADDRESS);
  await page.locator("input[type=file]").setInputFiles({ name: "өргөдөл.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });
  await expect(page.getByText("өргөдөл.pdf", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Бүртгэх" }).click();
  await page.waitForURL(/\/petitions\/[0-9a-f-]{36}$/);
  url = new URL(page.url()).pathname;
  await expect(page.getByTestId("petition-citizen")).toContainText(PHONE);
  fileHref = (await page.getByRole("link", { name: "өргөдөл.pdf" }).getAttribute("href"))!;

  await pick(page, "Ажилтан", await nameOf("quiz.a")); // the employee it is about
  await page.getByRole("button", { name: "Хуваарилах" }).click();
  await expect(page.locator("#petition-assignee-error")).toContainText("дурдсан ажилтанд");
  await pick(page, "Ажилтан", await nameOf("emp1.a"));
  await pick(page, "Нэгж", `${title} нэгж`);
  await page.getByRole("button", { name: "Хуваарилах" }).click();
  await expect(page.getByTestId("petition-history")).toContainText(`${title} нэгж · ${await nameOf("emp1.a")}`);
  await ctx.close();
});

test("нэгжийн удирдлага харна, гэхдээ иргэний мэдээлэл HTML-д ч байхгүй; бусад огт харахгүй", async ({ browser }) => {
  const m = await openAs(browser, "manager.a");
  const html = await (await m.page.request.get(url)).text();
  expect(html).toContain(title);
  expect(html).not.toMatch(SECRET);
  expect(html).not.toContain(fileHref);
  for (const path of ["/petitions?tab=open", "/petitions?tab=all", "/petitions/report"]) expect(await (await m.page.request.get(path)).text(), path).not.toMatch(SECRET);
  expect((await m.page.request.get(fileHref)).status()).toBe(404);
  await m.ctx.close();
  for (const who of ["quiz.a", "hr.a", "admin.b"]) {
    const { ctx, page } = await openAs(browser, who);
    const body = await (await page.request.get(url)).text();
    expect(body, who).not.toContain(title);
    expect(body, who).not.toMatch(SECRET);
    expect((await page.request.get(fileHref)).status(), who).toBe(404);
    await ctx.close();
  }
  // Neither the notification nor the audit log names the citizen
  await expect.poll(async () => (await sql`select count(*)::int as n from audit_logs where action like 'petition.%' and created_at >= ${since}`)[0].n).toBeGreaterThanOrEqual(4);
  const rows = await sql`select title || body as t from notifications where type = 'petition' and created_at >= ${since} union all select summary || coalesce(metadata::text, '') from audit_logs where action like 'petition.%' and created_at >= ${since}`;
  expect(rows.map((r) => r.t).join("\n")).not.toMatch(SECRET);
});

test("хариуцагч эхлүүлж, хариу бичнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/dashboard");
  await page.getByTestId("petitions-to-answer").click();
  await page.getByRole("link", { name: title }).filter({ visible: true }).click();
  await expect(page.getByTestId("petition-citizen")).toContainText(PHONE);
  const file = await page.request.get(fileHref);
  expect(file.status()).toBe(200);
  const [a] = await sql`select file_url from petition_attachments where id = ${fileHref.split("/").pop()!}`;
  expect((await page.request.get(a.file_url)).status()).toBeGreaterThanOrEqual(403); // never by the raw path
  await expect(page.getByTestId("petition-assign")).toHaveCount(0);
  await page.getByRole("button", { name: "Ажиллаж эхлэх" }).click();
  await expect(page.getByRole("button", { name: "Ажиллаж эхлэх" })).toHaveCount(0);
  await page.fill("#petition-answer", "Хуваарийг зассан.");
  await page.getByRole("button", { name: "Хариуг хадгалах" }).click();
  await expect(page.getByTestId("petition-reply")).toContainText("Хуваарийг зассан.");
  await ctx.close();
});

test("админ буцааж, дахин хариулсны дараа хаана; тайлан, Excel", async ({ browser }) => {
  const a = await openAs(browser, "admin.a");
  await a.page.goto(url);
  await a.page.getByRole("button", { name: "Дахин нээх" }).click();
  const dialog = a.page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Дахин нээх" }).click();
  await expect(dialog.locator("#petition-reason-error")).toBeVisible(); // a reason is required
  await dialog.locator("#petition-reason").fill("Огноо дутуу");
  await dialog.getByRole("button", { name: "Дахин нээх" }).click();
  await expect(a.page.locator("#petition-answer")).toHaveValue("Хуваарийг зассан.");
  await a.page.fill("#petition-answer", "Хуваарийг 12-р сарын 24-нд зассан.");
  await a.page.getByRole("button", { name: "Хариуг хадгалах" }).click();
  await a.page.getByRole("button", { name: "Өргөдлийг хаах" }).click();
  await dialog.getByRole("button", { name: "Өргөдлийг хаах" }).click();
  await expect(a.page.getByTestId("petition-actions")).toHaveCount(0);
  await expect(a.page.getByTestId("petition-history").getByRole("listitem")).toHaveCount(7);
  expect((await sql`select status from petitions where subject = ${title}`)[0].status).toBe("closed");

  await a.page.goto("/petitions/report");
  await expect(a.page.getByRole("row").filter({ hasText: `${title} сэдэв` })).toContainText("100%");
  const xlsx = await a.page.request.get("/api/petitions/export");
  expect(xlsx.status()).toBe(200);
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");
  await a.ctx.close();
  const e = await openAs(browser, "emp1.a");
  expect((await e.page.request.get("/api/petitions/export")).status()).toBe(404);
  await e.page.goto("/petitions/report");
  await expect(e.page.getByTestId("petition-totals")).toHaveCount(0);
  await e.ctx.close();
});

test("утасны өргөнд хэвтээ гүйхгүй; модуль унтраахад хаагдана", async ({ browser }) => {
  const a = await openAs(browser, "admin.a");
  await a.page.setViewportSize({ width: 375, height: 812 });
  await sql`update petitions set status = 'in_progress' where subject = ${title}`; // every form is open
  for (const path of [url, `${url}/edit`, "/petitions?tab=all", "/petitions/new", "/petitions/report", "/petitions/settings"]) {
    await a.page.goto(path);
    await expect(a.page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await a.page.evaluate(() => { const m = document.querySelector("main") ?? document.documentElement; return m.scrollWidth - m.clientWidth; }), path).toBeLessThanOrEqual(1);
  }
  await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, 'petitions', false)`;
  try {
    await a.page.goto("/petitions");
    await expect(a.page).toHaveURL(/\/module-disabled/);
    expect((await a.page.request.get(fileHref)).status()).toBe(404);
  } finally {
    await sql`delete from organization_modules where organization_id = ${org} and module_key = 'petitions'`;
  }
  await a.ctx.close();
});
