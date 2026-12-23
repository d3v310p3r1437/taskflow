import { test, expect } from "@playwright/test";
import { login } from "../../helpers";
import { openAs, connect, orgAId, runStart, cleanSideEffects, E2E, type Sql } from "./_db";

// RM-23: org A gets quiz + chat switched off (organization_modules rows); the sidebar hides them,
// their routes land on /module-disabled, core pages keep working and a quiz:take-only user sees
// the "no role" screen (their only permission belongs to the disabled module) instead of looping.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
let org = "";
const OFF = ["quiz", "chat"] as const;
const ERROR_BOUNDARY = "Хуудсыг ачаалахад алдаа гарлаа";

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  org = await orgAId(sql);
  await sql`delete from organization_modules where organization_id = ${org}`;
  for (const key of OFF) {
    await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, ${key}, false)`;
  }
});

test.afterAll(async () => {
  await sql`delete from organization_modules where organization_id = ${org}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("(а) sidebar-д унтраалттай модулийн цэс харагдахгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/dashboard");
  const nav = page.locator("aside nav").first();
  await expect(nav.getByRole("link", { name: "Хяналтын самбар" })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Дотоод чат" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Миний тест" })).toHaveCount(0);
  await expect(nav.getByRole("link", { name: "Тест удирдах" })).toHaveCount(0);
  // crossword is still on → the shared report stays
  await expect(nav.getByRole("link", { name: "Тест, тоглоомын тайлан" })).toBeVisible();
  await ctx.close();
});

test("(б) унтраалттай модулийн зам /module-disabled руу", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  for (const route of ["/chat", "/quiz/manage", "/quiz"]) {
    await page.goto(route);
    await expect(page, route).toHaveURL(/\/module-disabled$/);
    await expect(page.getByRole("heading", { name: "Энэ модуль идэвхгүй байна" })).toBeVisible();
  }
  await page.getByRole("link", { name: "Хяналтын самбар руу" }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await ctx.close();
});

test("(б2) client-side шилжилт, хуучин мэдэгдлийн холбоос → /module-disabled", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  // A soft navigation re-renders only the changed segments, so the (guarded)/layout check does not
  // run again: the client ModuleRouteGuard catches it.
  await page.goto("/dashboard");
  await page.evaluate(() => (window as unknown as { next: { router: { push: (h: string) => void } } }).next.router.push("/chat"));
  await expect(page).toHaveURL(/\/module-disabled$/);
  await expect(page.getByRole("heading", { name: "Энэ модуль идэвхгүй байна" })).toBeVisible();

  // An old notification pointing into the disabled module (its page redirects to /forbidden on its own)
  const [admin] = await sql`select id from users where email = 'admin.a@test.local'`;
  const title = `${E2E}${Date.now()} module-link`;
  await sql`insert into notifications (organization_id, user_id, type, title, body, link)
            values (${org}, ${admin.id}, 'info', ${title}, 'e2e', '/quiz/manage')`;
  await page.goto("/notifications");
  await page.getByRole("button", { name: new RegExp(title) }).click();
  await expect(page).toHaveURL(/\/module-disabled$/);
  await expect(page.getByRole("heading", { name: "Энэ модуль идэвхгүй байна" })).toBeVisible();
  await ctx.close();
});

test("(в) үндсэн хуудсууд 200, алдааны хилгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  for (const route of ["/dashboard", "/settings", "/my-profile"]) {
    const res = await page.goto(route);
    expect(res?.status(), route).toBe(200);
    await expect(page, route).toHaveURL(new RegExp(`${route}$`));
    await expect(page.getByText(ERROR_BOUNDARY), route).toHaveCount(0);
  }
  await ctx.close();
});

test("(г) зөвхөн quiz:take эрхтэй хэрэглэгч → «Дүр эрх оноогоогүй», redirect loop-гүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "quiz.a");
  for (const route of ["/dashboard", "/quiz"]) {
    const res = await page.goto(route);
    expect(res?.status(), route).toBe(200);
    await expect(page.getByRole("heading", { name: "Дүр эрх оноогоогүй байна" }), route).toBeVisible();
  }
  await ctx.close();
});

test("дахин асаахад (мөр устгавал) буцаад нээгдэнэ", async ({ browser }) => {
  await sql`delete from organization_modules where organization_id = ${org}`;
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/chat");
  await expect(page).toHaveURL(/\/chat$/);
  await ctx.close();
});

test("(д) quiz унтраалттай, crossword асаалттай → /quiz/report нээгдэнэ (алдааны хилгүй)", async ({ browser }) => {
  await sql`delete from organization_modules where organization_id = ${org}`;
  for (const key of OFF) {
    await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, ${key}, false)`;
  }
  const { ctx, page } = await openAs(browser, "admin.a");
  const res = await page.goto("/quiz/report");
  expect(res?.status()).toBe(200);
  await expect(page).toHaveURL(/\/quiz\/report/);
  await expect(page.getByText(ERROR_BOUNDARY)).toHaveCount(0);
  // the quiz-only "Нэгдсэн" tab is gone
  await expect(page.getByRole("button", { name: "Нэгдсэн", exact: true })).toHaveCount(0);
  await ctx.close();
});

// RM-23 Task 5: core pages that read a module's data degrade (that part hidden), never error.
test.describe("үндсэн хуудсууд — олон модуль унтраалттай", () => {
  const CORE_OFF = ["announcements", "letters", "requests", "briefings", "chat", "work-schedule", "badges", "leave"] as const;
  let employeeUserId = "";

  test.beforeAll(async () => {
    await sql`delete from organization_modules where organization_id = ${org}`;
    for (const key of CORE_OFF) {
      await sql`insert into organization_modules (organization_id, module_key, is_enabled) values (${org}, ${key}, false)`;
    }
    const [emp] = await sql`select u.id from users u join employee_profiles ep on ep.user_id = u.id
                            where u.organization_id = ${org} and u.is_active order by u.email limit 1`;
    employeeUserId = emp.id;
  });

  test.afterAll(async () => {
    await sql`delete from organization_modules where organization_id = ${org}`;
  });

  test("dashboard / my-profile / hr / settings / users — 200, алдааны хилгүй, модулийн хэсэг нуугдана", async ({ browser }) => {
    const { ctx, page } = await openAs(browser, "admin.a");
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    for (const route of ["/dashboard", "/my-profile", `/hr/${employeeUserId}`, "/settings", "/users"]) {
      const res = await page.goto(route);
      expect(res?.status(), route).toBe(200);
      await expect(page, route).toHaveURL(new RegExp(`${route}$`));
      await expect(page.getByText(ERROR_BOUNDARY), route).toHaveCount(0);
      // chat is off → no header chat button, no floating chat
      await expect(page.getByRole("link", { name: "Чат", exact: true }), route).toHaveCount(0);
    }
    // work-schedule off → no shift tab on the employee page
    await page.goto(`/hr/${employeeUserId}`);
    await expect(page.getByRole("tab", { name: "Цагийн хуваарь" })).toHaveCount(0);
    expect(errors).toEqual([]);
    await ctx.close();
  });
});

// RM-23 Task 6: super-admin switches modules per organization; the org-admin only sees a read-only list.
test.describe("супер админы «Модулиуд» хуудас", () => {
  // dev-only seed credential of the super-admin (scripts/seed.ts); the dev DB is enforced by connect()
  const SUPER = { email: "admin@taskflow.mn", password: "Admin1234!" };

  test.beforeAll(async () => {
    await sql`delete from organization_modules where organization_id = ${org}`;
  });
  test.afterAll(async () => {
    await sql`delete from organization_modules where organization_id = ${org}`;
    await sql`delete from organizations where name like ${E2E + "%"}`;
  });

  test("(а) org-admin /organizations/<id>/modules → /forbidden", async ({ browser }) => {
    const { ctx, page } = await openAs(browser, "admin.a");
    await page.goto(`/organizations/${org}/modules`);
    await expect(page).toHaveURL(/\/forbidden$/);
    await ctx.close();
  });

  test("байгууллага үүсгэхэд багц сонгож, нэг модуль нэмнэ → зөвхөн унтраасан модулиуд бичигдэнэ", async ({ browser }) => {
    const ctx = await login(browser, SUPER.email, SUPER.password);
    const page = await ctx.newPage();
    page.setDefaultTimeout(15_000);
    await page.goto("/organizations/new");

    const preset = page.getByLabel("Модулийн багц");
    await expect(preset).toHaveValue("full");
    await expect(page.getByRole("checkbox", { name: "OKR" })).toBeChecked();
    await preset.selectOption("government");
    await expect(page.getByRole("checkbox", { name: "OKR" })).not.toBeChecked();
    await expect(page.getByRole("checkbox", { name: "Хурлын үүрэг" })).toBeChecked();
    // adjusting one module makes it a custom set
    await page.getByRole("checkbox", { name: "OKR" }).check();
    await expect(preset).toHaveValue("custom");

    const name = `${E2E}${Date.now()} preset`;
    await page.getByLabel("Байгууллагын нэр").fill(name);
    await page.getByRole("button", { name: "Нэмэх" }).click();
    await expect(page).toHaveURL(/\/organizations$/);

    const [created] = await sql`select id from organizations where name = ${name}`;
    const rows = await sql`select module_key, is_enabled from organization_modules where organization_id = ${created.id} order by module_key`;
    expect(rows.map((r) => r.module_key)).toEqual(["badges", "crossword", "kpi", "org-values", "review360", "wordsearch"]);
    expect(rows.every((r) => r.is_enabled === false)).toBe(true);
    await expect.poll(async () =>
      (await sql`select summary from audit_logs where organization_id = ${created.id} and action = 'organization.created'`)[0]?.summary,
    ).toContain("Өөрөө сонгосон");

    await page.goto(`/organizations/${created.id}/modules`);
    await expect(page.getByRole("switch", { name: "KPI модуль" })).not.toBeChecked();
    await expect(page.getByRole("switch", { name: "OKR модуль" })).toBeChecked();
    // the edit form has no preset picker
    await page.goto(`/organizations/${created.id}/edit`);
    await expect(page.getByLabel("Байгууллагын нэр")).toHaveValue(name);
    await expect(page.getByLabel("Модулийн багц")).toHaveCount(0);
    await ctx.close();
  });

  test("(б)(в)(г) super-admin «Дотоод чат»-ыг унтрааж, дахин асаана; org-admin read-only жагсаалт", async ({ browser }) => {
    const superCtx = await login(browser, SUPER.email, SUPER.password);
    const sp = await superCtx.newPage();
    sp.setDefaultTimeout(15_000);
    await sp.goto(`/organizations/${org}/modules`);
    const chatSwitch = sp.getByRole("switch", { name: "Дотоод чат модуль" });
    await expect(chatSwitch).toBeChecked();

    await chatSwitch.click({ force: true });
    const dialog = sp.getByRole("dialog");
    await expect(dialog).toContainText("Өгөгдөл устахгүй");
    await expect(dialog).toContainText("хэрэглэгчдээс нуугдана");
    await dialog.getByRole("button", { name: "Унтраах" }).click();
    await expect(sp.getByText("«Дотоод чат» модуль унтраагдлаа.")).toBeVisible();
    await expect(chatSwitch).not.toBeChecked();

    const [row] = await sql`select is_enabled from organization_modules where organization_id = ${org} and module_key = 'chat'`;
    expect(row.is_enabled).toBe(false);
    await expect.poll(async () =>
      (await sql`select 1 from audit_logs where organization_id = ${org} and action = 'organization.module.disable' and created_at >= ${since}`).length,
    ).toBeGreaterThan(0);

    // the org's sidebar no longer has the chat
    const { ctx, page } = await openAs(browser, "admin.a");
    await page.goto("/dashboard");
    const nav = page.locator("aside nav").first();
    await expect(nav.getByRole("link", { name: "Хяналтын самбар" })).toBeVisible();
    await expect(nav.getByRole("link", { name: "Дотоод чат" })).toHaveCount(0);

    // org-admin read-only list: no switches, chat shown as off
    await page.goto("/settings/modules");
    await expect(page.getByRole("heading", { name: "Модулиуд" })).toBeVisible();
    await expect(page.getByRole("switch")).toHaveCount(0);
    await expect(page.getByText("Унтраалттай").first()).toBeVisible();

    // switch back on (no confirm) → chat is back
    await chatSwitch.click({ force: true });
    await expect(sp.getByText("«Дотоод чат» модуль асаагдлаа.")).toBeVisible();
    await expect(chatSwitch).toBeChecked();
    await page.goto("/chat");
    await expect(page).toHaveURL(/\/chat$/);

    await ctx.close();
    await superCtx.close();
  });
});
