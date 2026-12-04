import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, stamp, E2E, type Sql } from "./_db";

let sql: Sql;
let since: Date;
const title = `${stamp()} Хурал`;
const content = `${E2E}Үүрэг: тайлан бэлтгэх`;
let meetingUrl = "";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
});

test.afterAll(async () => {
  await sql`delete from meetings where title like ${E2E + "%"}`; // assignments → targets cascade
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("meetings: admin.a хурал үүсгэж, үүргийг emp1.a-д хуваарилна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/meetings/new");
  await page.getByPlaceholder("Хурлын нэр").fill(title);
  await page.locator('input[type="date"]').fill("2026-11-10");
  await page.getByRole("button", { name: "Хурал үүсгэх" }).click();
  await page.waitForURL(/\/meetings\/[0-9a-f-]{36}$/);
  meetingUrl = new URL(page.url()).pathname;
  await expect(page.getByRole("heading", { name: title })).toBeVisible();

  await page.getByRole("button", { name: "Үүрэг нэмэх" }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByPlaceholder("Хурлаас өгсөн үүрэг даалгаврыг тайлбарлана уу...").fill(content);
  await dlg.getByRole("button", { name: "Хэрэглэгчээр" }).click();
  await dlg.getByPlaceholder("Хэрэглэгч хайх...").fill("Анар");
  await dlg.getByLabel(/Болд Анар/).check();
  await dlg.getByRole("button", { name: "Үүрэг нэмэх" }).click();
  // Wait for the server action itself (toast + dialog closed), not just the text: the next test
  // updates the target row directly, and a slow commit made that UPDATE hit 0 rows (flaky).
  await expect(page.getByText("Үүрэг амжилттай нэмэгдлээ.")).toBeVisible();
  await expect(dlg).toHaveCount(0);
  await expect(page.getByText(content)).toBeVisible();
  await expect(page.getByText(/Болд Анар/).first()).toBeVisible();
  await ctx.close();
});

// MEET-001: the delegated specialist can open the meeting (delegation itself is set directly here).
// manager.a: same unit as emp1.a, no meeting permission, not a target of this meeting.
test("meetings: даатгагдсан мэргэжилтэн (manager.a) хурлыг нээж чадна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "manager.a");
  try {
    await page.goto(meetingUrl);
    await page.waitForURL("**/forbidden"); // before delegation: no access
    const delegated = await sql`
      update meeting_assignment_targets t set delegated_to_user_id = (select id from users where email = 'manager.a@test.local')
      from meeting_assignments a where a.id = t.assignment_id and a.content = ${content}
      returning t.id`;
    expect(delegated.length, "the target row must exist before delegating").toBe(1);
    await page.goto(meetingUrl);
    await expect(page.getByText(content)).toBeVisible();
    await page.goto("/meetings");
    await expect(page.locator("a:visible").filter({ hasText: title }).first()).toBeVisible();
  } finally {
    await ctx.close();
    await sql`
    update meeting_assignment_targets t set delegated_to_user_id = null
    from meeting_assignments a where a.id = t.assignment_id and a.content = ${content}`;
  }
});

test("meetings: emp1.a биелэлт бичиж илгээнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto(meetingUrl);
  await expect(page.getByText(content)).toBeVisible();
  await page.getByRole("button", { name: "Биелэлт бичих" }).click();
  await page.getByPlaceholder("Үүргийн биелэлтийн дэлгэрэнгүй тайлбар бичнэ үү...").fill("E2E·Биелэлт бэлэн");
  await page.getByRole("button", { name: "Хадгалах" }).click();
  await expect(page.getByText("E2E·Биелэлт бэлэн")).toBeVisible();
  await page.getByRole("button", { name: "Зөвшөөрөх" }).click();
  await expect(page.getByText(/Илгээсэн:/)).toBeVisible();
  await ctx.close();
});

test("meetings: admin.a биелэлтийг үнэлнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(meetingUrl);
  await expect(page.getByText("E2E·Биелэлт бэлэн")).toBeVisible();
  await page.getByRole("button", { name: "Үнэлэх", exact: true }).click();
  const dlg = page.getByRole("dialog");
  await dlg.getByPlaceholder("0–100").fill("85");
  await dlg.getByRole("button", { name: "Үнэлэх", exact: true }).click();
  await expect(page.getByText("85%").first()).toBeVisible();
  await expect(page.getByText(/Үнэлэгдсэн:/)).toBeVisible();
  await ctx.close();
});

// MEET-004 / Q-45: a meeting with evaluated scores cannot be deleted (UI + server)
test("meetings: үнэлэгдсэн оноотой хурлыг устгах боломжгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(meetingUrl);
  // header (meeting) + the evaluated assignment both show the disabled state; no active delete button.
  // The server-side refusal is covered by the checkDeletable unit test and the FOR UPDATE/FOR SHARE locking.
  await expect(page.getByText("Устгах боломжгүй")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Устгах", exact: true })).toHaveCount(0);
  await ctx.close();
});

// MEET-004: deleting a meeting without scores is a soft delete — the row stays, the list hides it
test("meetings: үнэлгээгүй хурлыг устгахад soft delete хийгдэж жагсаалтаас алга болно", async ({ browser }) => {
  const title2 = `${title} (устгах)`;
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto("/meetings/new");
  await page.getByPlaceholder("Хурлын нэр").fill(title2);
  await page.locator('input[type="date"]').fill("2026-11-11");
  await page.getByRole("button", { name: "Хурал үүсгэх" }).click();
  await page.waitForURL(/\/meetings\/[0-9a-f-]{36}$/);
  const url2 = new URL(page.url()).pathname;
  await page.getByRole("button", { name: "Устгах", exact: true }).click();
  await page.getByRole("button", { name: "Тийм, устгах" }).click();
  await page.waitForURL(/\/meetings$/);
  await expect(page.getByText(title2)).toHaveCount(0);
  const [m] = await sql`select deleted_at, deleted_by from meetings where title = ${title2}`;
  expect(m.deleted_at).not.toBeNull();
  expect(m.deleted_by).not.toBeNull();
  const res = await page.goto(url2);
  expect(res?.status()).toBe(404);
  await ctx.close();
});
