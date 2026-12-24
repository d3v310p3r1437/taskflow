import { test, expect, type Page } from "@playwright/test";
import { openAs, connect, orgAId, runStart, cleanSideEffects, stamp, type Sql } from "./_db";

// MP-18: draft → publish → employee acknowledges → v2 asks again; strangers get nothing; report, Excel, reminder; phone width.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
let org = "";
let emp = "";
let unit = "";
let url = "";
let fileHref = "";
const title = stamp();

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  await sql`delete from organization_modules where organization_id = ${org} and module_key = 'policies'`;
  // A unit of its own, so that only emp1.a is concerned
  [{ id: emp }] = await sql`select id from users where email like 'emp1.a@%'` as unknown as [{ id: string }];
  [{ id: unit }] = await sql`insert into org_units (organization_id, name) values (${org}, ${title + " нэгж"}) returning id` as unknown as [{ id: string }];
  await sql`insert into user_org_units (user_id, org_unit_id, is_primary) values (${emp}, ${unit}, false)`;
});

test.afterAll(async () => {
  await sql`delete from uploads where module = 'policies' and created_at >= ${since} and organization_id = ${org}`;
  await sql`delete from policies where title like ${title + "%"}`;
  if (unit) {
    await sql`delete from user_org_units where org_unit_id = ${unit}`;
    await sql`delete from org_units where id = ${unit}`;
  }
  await cleanSideEffects(sql, since);
  await sql.end();
});

async function publish(page: Page) {
  await page.getByTestId("policy-manage").getByRole("button", { name: "Нийтлэх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Нийтлэх" }).click();
  await expect(page.getByRole("button", { name: "Нийтлэх" })).toHaveCount(0);
}
async function acknowledge(page: Page) {
  const panel = page.getByTestId("policy-ack");
  await expect(panel.getByRole("button", { name: "Баталгаажуулах" })).toBeDisabled(); // opening is not reading
  await panel.getByRole("checkbox").check();
  await panel.getByRole("button", { name: "Баталгаажуулах" }).click();
  await expect(page.getByTestId("policy-acked")).toBeVisible();
}

test("админ файлтай ноорог үүсгэнэ; нийтлэхээс өмнө ажилтанд харагдахгүй", async ({ browser }) => {
  const a = await openAs(browser, "admin.a");
  await a.page.goto("/policies/new");
  await a.page.getByRole("button", { name: "Ноорог хадгалах" }).click();
  await expect(a.page.locator("#policy-title-error")).toBeVisible();
  await a.page.fill("#policy-title", title);
  await a.page.getByLabel("Бүх ажилтан").uncheck();
  await a.page.getByLabel("Нэгж хайх").fill(title);
  await a.page.getByRole("checkbox", { name: `${title} нэгж` }).check();
  await a.page.fill("#policy-body", "Нэгдүгээр зүйл. Ажлын цаг.");
  await a.page.locator("input[type=file]").setInputFiles({ name: "журам.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF") });
  await expect(a.page.getByText("журам.pdf", { exact: true })).toBeVisible();
  await a.page.getByRole("button", { name: "Ноорог хадгалах" }).click();
  await a.page.waitForURL(/\/policies\/[0-9a-f-]{36}$/);
  url = new URL(a.page.url()).pathname;
  fileHref = (await a.page.getByRole("link", { name: "журам.pdf" }).getAttribute("href"))!;

  const e = await openAs(browser, "emp1.a");
  await e.page.goto(url);
  await expect(e.page.getByText(title)).toHaveCount(0);
  expect((await e.page.request.get(fileHref)).status()).toBe(404);
  await e.ctx.close();
  await publish(a.page);
  await a.ctx.close();
});

test("ажилтан танилцаж баталгаажуулна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/dashboard");
  await page.getByTestId("policies-to-read").click();
  await page.getByRole("link", { name: title }).filter({ visible: true }).click();
  await expect(page.getByText("Нэгдүгээр зүйл. Ажлын цаг.")).toBeVisible();
  const file = await page.request.get(fileHref);
  expect(file.status()).toBe(200);
  expect(file.headers()["content-disposition"]).toContain("attachment");
  const [v] = await sql`select file_url from policy_versions where id = ${fileHref.split("/").at(-2)!}`;
  expect((await page.request.get(v.file_url)).status()).toBeGreaterThanOrEqual(403); // never by the raw path
  await acknowledge(page);
  await ctx.close();
});

test("хамааралгүй ажилтан, өөр байгууллага журам, файл, тайланг нээхгүй", async ({ browser }) => {
  for (const who of ["quiz.a", "admin.b"]) {
    const { ctx, page } = await openAs(browser, who);
    for (const path of [url, `${url}/report`]) {
      await page.goto(path);
      await expect(page.getByText(title)).toHaveCount(0);
    }
    expect((await page.request.get(fileHref)).status()).toBe(404);
    expect((await page.request.get(`/api/policies/export?id=${url.split("/").pop()}`)).status()).not.toBe(200);
    await ctx.close();
  }
  const e = await openAs(browser, "emp1.a"); // may read the policy, not who acknowledged it
  await e.page.goto(`${url}/report`);
  await expect(e.page.getByTestId("policy-totals")).toHaveCount(0);
  await e.ctx.close();
});

test("шинэ хувилбар дахин танилцахыг шаардана; тайлан, Excel, сануулга", async ({ browser }) => {
  const a = await openAs(browser, "admin.a");
  await a.page.goto(url);
  await a.page.getByRole("link", { name: "Шинэ хувилбар" }).click();
  await expect(a.page.locator("#policy-body")).toHaveValue("Нэгдүгээр зүйл. Ажлын цаг.");
  await a.page.fill("#policy-body", "Хоёрдугаар найруулга.");
  await a.page.fill("#policy-change-note", "Ажлын цаг өөрчлөгдсөн");
  await a.page.getByRole("button", { name: "Ноорог хадгалах" }).click();
  await a.page.waitForURL((u) => u.pathname === url);
  await publish(a.page);

  await a.page.goto(`${url}/report`);
  await expect(a.page.getByRole("row").filter({ hasText: "Танилцаагүй" })).toHaveCount(1);
  const xlsx = await a.page.request.get(`/api/policies/export?id=${url.split("/").pop()}`);
  expect(xlsx.status()).toBe(200);
  expect((await xlsx.body()).subarray(0, 2).toString()).toBe("PK");
  const remind = a.page.getByRole("button", { name: "Сануулах (1)" });
  await remind.click();
  await expect(a.page.getByText("1 хүнд сануулга илгээлээ.")).toBeVisible();
  await remind.click();
  await expect(a.page.getByText("Нэг журмаар 10 минутад нэг удаа сануулна.")).toBeVisible();
  await expect.poll(async () => (await sql`select count(*)::int as n from notifications where user_id = ${emp} and type = 'policy' and created_at >= ${since}`)[0].n).toBe(3);

  const e = await openAs(browser, "emp1.a");
  await e.page.goto(url);
  await expect(e.page.getByText("Өөрчлөлт: Ажлын цаг өөрчлөгдсөн").first()).toBeVisible();
  await acknowledge(e.page);
  await e.ctx.close();
  await a.page.reload();
  await expect(a.page.getByRole("button", { name: "Сануулах (0)" })).toBeDisabled();
  await a.ctx.close();
});

test("утасны өргөнд хэвтээ гүйхгүй; модуль унтраахад хаагдана", async ({ browser }) => {
  const a = await openAs(browser, "admin.a");
  await a.page.setViewportSize({ width: 375, height: 812 });
  for (const path of [url, "/policies?tab=manage", `${url}/report`, `${url}/edit`, `${url}/edit?part=version`]) {
    await a.page.goto(path);
    await expect(a.page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await a.page.evaluate(() => { const m = document.querySelector("main") ?? document.documentElement; return m.scrollWidth - m.clientWidth; }), path).toBeLessThanOrEqual(1);
  }
  await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, 'policies', false)`;
  try {
    await a.page.goto("/policies");
    await expect(a.page).toHaveURL(/\/module-disabled/);
    expect((await a.page.request.get(fileHref)).status()).toBe(404);
  } finally {
    await sql`delete from organization_modules where organization_id = ${org} and module_key = 'policies'`;
  }
  await a.ctx.close();
});
