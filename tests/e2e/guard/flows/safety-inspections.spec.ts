import { test, expect } from "@playwright/test";
import { openAs, connect, orgAId, runStart, cleanSideEffects, stamp, type Sql } from "./_db";

// MP-22 B: check sheet → an hse:inspect holder fills it in on a phone (autosave, reload, offline) → finished → one action per «Үгүй» → report, Excel; who is kept out.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
let org = "";
let role = "";
let url = "";
const T = stamp();
const Q = ["Гал унтраагуур байрандаа байна уу?", "Гарц чөлөөтэй байна уу?", "Хаалт бүтэн байна уу?"];
const userId = async (who: string) => (await sql`select id from users where email like ${who + "@%"}`)[0].id as string;
const nameOf = async (who: string) => { const [u] = await sql`select last_name, first_name from users where email like ${who + "@%"}`; return [u.last_name, u.first_name].filter(Boolean).join(" "); };
const saved = () => sql`select a.answer, a.note from hse_inspection_answers a join hse_inspections i on i.id = a.inspection_id where i.title = ${T} order by a.order_index`;

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  await sql`delete from organization_modules where organization_id = ${org} and module_key = 'safety'`;
  [{ id: role }] = await sql`insert into roles (organization_id, name) values (${org}, ${T + " дүр"}) returning id` as unknown as [{ id: string }];
  await sql`insert into role_permissions (role_id, permission_id) select ${role}, id from permissions where key = 'hse:inspect'`;
  await sql`insert into user_roles (user_id, role_id) values (${await userId("manager.a")}, ${role})`;
});

test.afterAll(async () => {
  await sql`delete from hse_inspections where title = ${T}`;
  await sql`delete from hse_checklists where title = ${T}`;
  await sql`delete from hse_reports where location like ${T + "%"}`;
  if (role) {
    await sql`delete from user_roles where role_id = ${role}`;
    await sql`delete from role_permissions where role_id = ${role}`;
    await sql`delete from roles where id = ${role}`;
  }
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("админ хяналтын хуудас үүсгэнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/safety/checklists/new");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.locator("#checklist-title-error")).toBeVisible();
  await expect(page.locator("#questions-0-error")).toContainText("Дор хаяж нэг асуулт");
  await page.fill("#checklist-title", T);
  await page.fill("#section-0", "Галын аюулгүй байдал");
  await page.fill("#questions-0", `${Q[0]}\n\n  ${Q[1]}  \n`);
  await page.getByRole("button", { name: "Хэсэг нэмэх" }).click();
  await page.fill("#section-1", "Тоног төхөөрөмж");
  await page.fill("#questions-1", Q[2]);
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await page.waitForURL(/\/safety\/checklists$/);
  await expect(page.getByTestId("checklists").getByRole("listitem").filter({ hasText: T })).toContainText("3 асуулт");
  await ctx.close();
});

test("үзлэг хийх эрхтэй хүн утсаар бөглөнө: автоматаар хадгалж, сүлжээ тасрахад алдахгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/safety/inspections");
  await expect(page.getByRole("link", { name: "Хяналтын хуудас", exact: true })).toHaveCount(0); // only hse:manage edits the sheets
  await page.getByRole("link", { name: "Үзлэг эхлүүлэх" }).click();
  await page.waitForURL(/\/inspections\/new$/);
  await page.getByRole("button", { name: "Эхлүүлэх" }).click();
  await expect(page.locator("#inspection-location-error")).toBeVisible();
  await page.selectOption("#inspection-sheet", { label: `${T} (3 асуулт)` });
  await page.fill("#inspection-location", `${T} агуулах`);
  await page.getByRole("button", { name: "Эхлүүлэх" }).click();
  await page.waitForURL(/\/inspections\/[0-9a-f-]{36}$/);
  url = new URL(page.url()).pathname;

  const box = (i: number) => page.getByRole("group", { name: Q[i] });
  const state = page.getByTestId("inspection-save");
  await box(0).getByText("Тийм", { exact: true }).click();
  await box(1).getByText("Үгүй", { exact: true }).click();
  await expect(state).toHaveAttribute("data-state", "saved");
  expect((await saved()).map((r) => r.answer)).toEqual(["yes", "no", null]);

  await ctx.setOffline(true);
  await box(1).getByRole("textbox").fill("Хайрцаг тавьсан");
  await expect(state).toHaveAttribute("data-state", "failed");
  await expect(box(1).getByRole("textbox")).toHaveValue("Хайрцаг тавьсан");
  await ctx.setOffline(false); // the "online" event sends it by itself
  await expect(state).toHaveAttribute("data-state", "saved");
  await page.reload();
  await expect(box(1).getByRole("textbox")).toHaveValue("Хайрцаг тавьсан");
  await expect(page.getByTestId("inspection-progress")).toContainText("2/3 · зөрчил 1");

  await page.getByRole("button", { name: "Үзлэгийг дуусгах" }).click();
  await expect(box(2).getByRole("alert")).toBeVisible(); // unanswered
  await expect(page.getByText("1 асуулт дутуу байна.")).toBeVisible();
  await box(2).getByText("Үгүй", { exact: true }).click();
  await page.getByRole("button", { name: "Үзлэгийг дуусгах" }).click();
  await expect(box(2).getByRole("alert")).toContainText("юу болохыг бичнэ үү");
  await box(2).getByRole("textbox").fill("Хаалт хагарсан");
  // The bar with the button sits right above the phone's bottom bar, neither under it nor floating over the questions
  const gap = await page.evaluate(() => document.querySelector("[data-testid=\"mobile-tab-bar\"]")?.getBoundingClientRect().top ?? 0) - (await page.getByTestId("inspection-progress").evaluate((e) => e.closest(".sticky")!.getBoundingClientRect().bottom));
  expect(gap).toBeGreaterThanOrEqual(0);
  expect(gap).toBeLessThan(40);
  await expect(state).toHaveAttribute("data-state", "saved");
  await page.getByRole("button", { name: "Үзлэгийг дуусгах" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Дуусгах" }).click();
  await expect(page.getByTestId("inspection-score")).toContainText("33%");
  await ctx.close();
});

test("зөрчил бүрээс нэг товчоор арга хэмжээ; нэг мэдээлэлд нэгдэнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.goto(url);
  for (const i of [1, 2]) {
    await page.getByRole("button", { name: `Арга хэмжээ үүсгэх: ${Q[i]}` }).click();
    const form = page.getByTestId("inspection-action");
    await expect(form.getByLabel("Юу хийх вэ?")).toHaveValue(i === 1 ? "Хайрцаг тавьсан" : "Хаалт хагарсан");
    await form.locator("[id^='a-']").first().click();
    await page.getByRole("combobox", { name: /хайх/ }).fill(await nameOf("emp1.a"));
    await page.getByRole("option", { name: await nameOf("emp1.a") }).first().click();
    await form.locator("input[type=date]").fill("2099-01-01");
    await form.getByRole("button", { name: "Үүсгэх" }).click();
    await expect(form).toHaveCount(0);
  }
  const reports = await sql`select id, status, investigator_id from hse_reports where location = ${`${T} агуулах`}`;
  expect(reports.map((r) => [r.status, r.investigator_id])).toEqual([["action_required", await userId("manager.a")]]);
  await page.getByRole("link", { name: /^ХБ-/ }).click();
  await expect(page.getByTestId("safety-actions").getByRole("listitem")).toHaveCount(2);
  await ctx.close();
  const e = await openAs(browser, "emp1.a");
  await e.page.goto("/safety?tab=tasks");
  await expect(e.page.getByTestId("safety-tasks").getByRole("listitem").filter({ hasText: T })).toHaveCount(2);
  await e.page.goto(url); // the assignee works from the report, not from the inspection
  await expect(e.page.getByTestId("inspection-score")).toHaveCount(0);
  await e.ctx.close();
});

test("тайлан, Excel; эрхгүй хүн, өөр байгууллага хаагдана; утасны өргөнд хэвтээ гүйхгүй", async ({ browser }) => {
  const a = await openAs(browser, "admin.a");
  await a.page.goto("/safety/report");
  await expect(a.page.getByTestId("inspection-summary").getByRole("row").filter({ hasText: T })).toContainText("33%");
  expect((await a.page.request.get("/api/safety/export")).status()).toBe(200);
  const [sheet] = await sql`select id from hse_checklists where title = ${T}`;
  await a.page.setViewportSize({ width: 375, height: 812 });
  for (const path of [url, "/safety/inspections", "/safety/inspections/new", "/safety/checklists", `/safety/checklists/${sheet.id}`, "/safety/report"]) {
    await a.page.goto(path);
    await expect(a.page.getByRole("heading", { level: 1 })).toBeVisible();
    expect(await a.page.evaluate(() => { const m = document.querySelector("main")!; return m.scrollWidth - m.clientWidth; }), path).toBeLessThanOrEqual(1);
  }
  await a.ctx.close();
  for (const who of ["admin.b", "hr.a"]) {
    const x = await openAs(browser, who);
    for (const path of [url, `/safety/checklists/${sheet.id}`]) expect(await (await x.page.request.get(path)).text(), `${who} ${path}`).not.toContain(T);
    await x.ctx.close();
  }
  await expect.poll(async () => (await sql`select count(*)::int as n from audit_logs where action in ('hse.checklist_created', 'hse.inspection_finished') and created_at >= ${since}`)[0].n).toBe(2);
});
