import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, orgAId, E2E, type Sql } from "./_db";

// 4.8: announcement sub-units (ANN-005), audience-only reads (ANN-007), unit-scoped publishing (D-29).
let sql: Sql;
let since: Date;
const title = `${stamp()} Дэд нэгжийн зарлал`;
let annId = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const org = await orgAId(sql);
  const [admin] = await sql`select id from users where email = 'admin.a@test.local'`;
  const [hq] = await sql`select id from org_units where organization_id = ${org} and name = 'Тест төв газар А'`;
  const [a] = await sql`
    insert into announcements (organization_id, author_id, title, content, audience_type, priority)
    values (${org}, ${admin.id}, ${title}, ${E2E + "Агуулга"}, 'units', 'normal') returning id`;
  annId = a.id as string;
  // target = parent unit only; emp1.a sits in a child unit
  await sql`insert into announcement_targets (announcement_id, org_unit_id, include_subunits) values (${annId}, ${hq.id}, false)`;
});

test.afterAll(async () => {
  await sql`delete from announcements where title like ${E2E + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("ANN-005: дэд нэгжийг оруулаагүй бол хүүхэд нэгжийн ажилтан харахгүй, оруулбал харна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  try {
    await page.goto("/announcements");
    await expect(page.getByText(title)).toHaveCount(0);
    await sql`update announcement_targets set include_subunits = true where announcement_id = ${annId}`;
    await page.goto("/announcements");
    await expect(page.getByText(title).first()).toBeVisible();
  } finally {
    await ctx.close();
  }
});

test("ANN-007: аудиторийн ажилтан нээхэд уншсан бүртгэгдэнэ (render дотор биш, клиентээс)", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  try {
    await page.goto(`/announcements/${annId}`);
    await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
    await expect.poll(async () => {
      const [r] = await sql`select count(*)::int as n from announcement_reads ar join users u on u.id = ar.user_id
        where ar.announcement_id = ${annId} and u.email = 'emp1.a@test.local'`;
      return r.n;
    }).toBe(1);
  } finally {
    await ctx.close();
  }
});

test("ANN-007: аудиторийн гадуурх хүн (ХН-ийн өөр нэгж биш, зохиогч) нээхэд уншсан тоологдохгүй", async ({ browser }) => {
  await sql`update announcement_targets set include_subunits = false,
    org_unit_id = (select id from org_units where name = 'Тест санхүүгийн хэлтэс А' limit 1) where announcement_id = ${annId}`;
  const { ctx, page } = await openAs(browser, "admin.a"); // org manager, outside the finance unit
  try {
    await page.goto(`/announcements/${annId}`);
    await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
    await page.waitForTimeout(1500);
    const [r] = await sql`select count(*)::int as n from announcement_reads ar join users u on u.id = ar.user_id
      where ar.announcement_id = ${annId} and u.email = 'admin.a@test.local'`;
    expect(r.n).toBe(0);
  } finally {
    await ctx.close();
  }
});

test("D-29: нэгжийн удирдлага өөрийн нэгж рүү л зарлал нийтэлнэ («Бүх ажилтан» сонголтгүй)", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  try {
    await page.goto("/announcements/new");
    await expect(page.getByRole("button", { name: "Нэгжүүд" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Бүх ажилтан" })).toHaveCount(0);
    await expect(page.getByText("Дэд нэгжүүдийг оруулах")).toBeVisible();
  } finally {
    await ctx.close();
  }
});

// Double-check (4.8, Ноцтой): a unit manager opening an announcement outside their scope must get a
// normal read-only page (management sections used to throw FORBIDDEN and crash the page).
test("D-29: нэгжийн удирдлага хүрээнээс гадуурх зарлалыг нээхэд хуудас хэвийн (удирдах хэсэггүй)", async ({ browser }) => {
  await sql`update announcements set audience_type = 'all' where id = ${annId}`;
  await sql`delete from announcement_targets where announcement_id = ${annId}`;
  const { ctx, page } = await openAs(browser, "manager.a");
  try {
    await page.goto(`/announcements/${annId}`);
    await expect(page.getByRole("heading", { name: title }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /Засах/ })).toHaveCount(0);
  } finally {
    await ctx.close();
  }
});
