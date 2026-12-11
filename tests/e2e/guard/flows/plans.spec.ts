import { test, expect } from "@playwright/test";
import { openAs, connect, E2E, runStart, cleanSideEffects, type Sql } from "./_db";

// RM-01a: admin.a (plan:manage) builds and activates a plan → emp1.a reports fulfilment →
// admin.a returns it (reason required) → emp1.a resubmits → admin.a approves.
test.describe.configure({ mode: "serial" });

let sql: Sql;
let since: Date;
const ts = Date.now();
const PLAN = `${E2E}${ts} төлөвлөгөө`;
const ITEM = `${E2E}${ts} зорилт`;
let empName = "";
let planId = "";

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const [emp] = await sql`select last_name, first_name from users where email = 'emp1.a@test.local'`;
  empName = `${emp.last_name ?? ""} ${emp.first_name ?? ""}`.trim();
});

test.afterAll(async () => {
  await sql`delete from plans where title like ${E2E + ts + "%"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("менежер төлөвлөгөө үүсгэж, зорилт нэмээд идэвхжүүлнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/plans?tab=plans");
  await page.getByRole("button", { name: "Төлөвлөгөө үүсгэх" }).click();
  const dlg = page.getByRole("dialog");
  // RM-18: client-side validation — empty title shows inline without a request
  await dlg.getByRole("button", { name: "Хадгалах" }).click();
  await expect(dlg.getByText("Энэ талбарыг бөглөнө үү.")).toBeVisible();
  await dlg.getByLabel("Нэр").fill(PLAN);
  await dlg.getByRole("button", { name: "Хадгалах" }).click();
  await page.waitForURL(/\/plans\/[0-9a-f-]{36}$/);
  planId = page.url().split("/").pop()!;

  // Activation needs at least one item
  await page.getByRole("button", { name: "Идэвхжүүлэх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Идэвхжүүлэх" }).click();
  await expect(page.getByText("Дор хаяж нэг зорилт нэмнэ үү.")).toBeVisible();

  await page.getByRole("button", { name: "Зорилт нэмэх" }).click();
  const item = page.getByRole("dialog");
  await item.getByLabel(/^Зорилт/).fill(ITEM);
  await item.getByLabel("Тоон зорилт").fill("200");
  await item.getByLabel("Хэмжих нэгж").fill("ш");
  await item.getByLabel("Хариуцагч").click();
  await page.getByRole("option", { name: empName }).click();
  await item.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText(ITEM)).toBeVisible();

  await page.getByRole("button", { name: "Идэвхжүүлэх" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Идэвхжүүлэх" }).click();
  await expect.poll(async () => (await sql`select status from plans where id = ${planId}`)[0]?.status).toBe("active");
  await expect.poll(async () => (await sql`select count(*)::int as n from notifications n join users u on u.id = n.user_id
                                            where u.email = 'emp1.a@test.local' and n.type = 'plan' and n.created_at >= ${since}`)[0].n).toBeGreaterThan(0);
  await ctx.close();
});

test("ажилтан биелэлт илгээнэ — хувь автомат (бодит ÷ зорилт)", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/plans");
  // non-managers see only «Миний зорилтууд»
  await expect(page.getByRole("link", { name: "Хянах" })).toHaveCount(0);
  const card = page.getByRole("article", { name: ITEM });
  await card.getByRole("button", { name: "Биелэлт бичих" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByLabel(/Бодит утга/).fill("150");
  await expect(dlg.getByText("Биелэлт: 75%")).toBeVisible();
  await dlg.getByLabel("Тайлбар").fill("e2e тайлан");
  await dlg.getByRole("button", { name: "Хянуулахаар илгээх" }).click();
  await expect(card.getByText("Хянагдаж байна")).toBeVisible();
  const [f] = await sql`select f.status, f.percentage from fulfillments f join plan_items i on i.id = f.plan_item_id where i.title = ${ITEM}`;
  expect(f.status).toBe("submitted");
  expect(Number(f.percentage)).toBe(75);
  await ctx.close();
});

test("менежер шалтгаантай буцааж, дахин илгээснийг батална", async ({ browser }) => {
  const mgr = await openAs(browser, "admin.a");
  await mgr.page.goto("/plans?tab=review");
  const card = mgr.page.getByRole("article", { name: ITEM });
  await card.getByRole("button", { name: "Буцаах" }).click();
  const dlg = mgr.page.getByRole("dialog");
  await dlg.getByRole("button", { name: "Буцаах" }).click();
  await expect(dlg.getByText("Буцаах шалтгааныг бичнэ үү.")).toBeVisible();
  await dlg.getByLabel("Шалтгаан").fill("Нотлох баримт хавсаргана уу");
  await dlg.getByRole("button", { name: "Буцаах" }).click();
  await expect(dlg).toHaveCount(0); // the dialog hides the page from the a11y tree while open
  await expect(card).toHaveCount(0);
  await expect.poll(async () => (await sql`select f.status from fulfillments f join plan_items i on i.id = f.plan_item_id
                                          where i.title = ${ITEM} order by f.updated_at desc limit 1`)[0]?.status).toBe("rejected");

  const emp = await openAs(browser, "emp1.a");
  await emp.page.goto("/plans");
  const mine = emp.page.getByRole("article", { name: ITEM });
  await expect(mine.getByText(/Буцаагдсан: Нотлох баримт/)).toBeVisible();
  await mine.getByRole("button", { name: "Биелэлт бичих" }).click();
  await emp.page.getByRole("dialog").getByLabel(/Бодит утга/).fill("200");
  await emp.page.getByRole("dialog").getByRole("button", { name: "Хянуулахаар илгээх" }).click();
  await expect(mine.getByText("Хянагдаж байна")).toBeVisible();

  await mgr.page.reload();
  await mgr.page.getByRole("article", { name: ITEM }).getByRole("button", { name: "Батлах" }).click();
  await expect(mgr.page.getByRole("article", { name: ITEM })).toHaveCount(0);
  await expect.poll(async () => (await sql`select status from plan_items where title = ${ITEM}`)[0]?.status).toBe("done");

  await emp.page.reload();
  await expect(emp.page.getByRole("article", { name: ITEM }).getByText("100%")).toBeVisible();
  await mgr.ctx.close();
  await emp.ctx.close();
});

test("оролцоогүй ажилтан төлөвлөгөөг нээж чадахгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "hr.a");
  await page.goto(`/plans/${planId}`);
  await expect(page).toHaveURL(/\/forbidden/);
  await ctx.close();
});

test("нэгжийн менежер (plan:manage:unit) байгууллагын түвшний төлөвлөгөөг удирдахгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  await page.goto("/plans?tab=plans");
  await expect(page.getByRole("button", { name: "Төлөвлөгөө үүсгэх" })).toBeVisible();
  await expect(page.getByRole("link", { name: new RegExp(PLAN) })).toHaveCount(0);
  await page.goto(`/plans/${planId}`);
  await expect(page).toHaveURL(/\/forbidden/);
  await ctx.close();
});
