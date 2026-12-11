import { test, expect, type Locator, type Page } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, orgAId, E2E, type Sql } from "./_db";

// RM-10 (Q-59) + RM-10b: participants propose words (the puzzle's own min–max: here 3 required +
// 1 optional) while the puzzle is "collecting". Sending words joins the puzzle; the admin's review
// page and the participant's card refresh live (SSE signals). The admin who takes part sends words
// from the review page, approves everything pending at once, generates the grid (→ "draft") and
// publishes — the participant's card follows each step without a reload and is already joined.
let sql: Sql;
let since: Date;
let puzzleId = "";
let adminId = "";
let emp1Id = "";
const title = `${E2E}${Date.now()} Үг цуглуулах`;
const EMP_WORDS = ["ДЭЛХИЙ", "НАРАН", "ОДОНТ"];
const ADMIN_WORDS = ["ГЭРЭЛ", "МӨНХ", "ЦАСАН"];
const ALL_WORDS = [...EMP_WORDS, ...ADMIN_WORDS];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const org = await orgAId(sql);
  const users = await sql`select id, email from users where email in ('admin.a@test.local','emp1.a@test.local','emp2.a@test.local')`;
  const id = (e: string) => users.find((u) => u.email === e)!.id as string;
  adminId = id("admin.a@test.local");
  emp1Id = id("emp1.a@test.local");
  const [p] = await sql`
    insert into wordsearch_puzzles (organization_id, title, grid_rows, grid_cols, language, status, word_source,
                                    grid_letters, created_by, collect_min_words, collect_max_words)
    values (${org}, ${title}, 15, 15, 'mn', 'collecting', 'collect', '[]'::jsonb, ${adminId}, 3, 4)
    returning id`;
  puzzleId = p.id as string;
  // the creator chose to take part
  await sql`insert into wordsearch_participants (puzzle_id, organization_id, user_id) values (${puzzleId}, ${org}, ${adminId})`;
  // emp2 already proposed НАРАН → the admin sees it ×2 after emp1 submits
  await sql`insert into wordsearch_submissions (organization_id, puzzle_id, user_id, word, word_normalized)
            values (${org}, ${puzzleId}, ${id("emp2.a@test.local")}, 'наран', 'НАРАН')`;
});

test.afterAll(async () => {
  if (puzzleId) await sql`delete from wordsearch_puzzles where id = ${puzzleId}`; // submissions / placements / participants cascade
  await sql`delete from wordsearch_words where category = 'Оролцогчдын үг' and created_by = ${adminId}
            and created_at >= ${since} and word_normalized in ${sql(ALL_WORDS)}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

function cardOf(page: Page): Locator {
  return page.getByRole("heading", { name: title }).locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
}

test("RM-10b: оролцогч заавал/нэмэлт үг илгээж нэгдэнэ, хоёр тал шууд шинэчлэгдэнэ", async ({ browser }) => {
  const admin = await openAs(browser, "admin.a");
  await admin.page.goto(`/wordsearch/manage/${puzzleId}`);
  const naran = admin.page.locator('tr[data-word="НАРАН"]');
  await expect(naran).toBeVisible();
  await expect(naran).not.toContainText("×2");

  const emp = await openAs(browser, "emp1.a");
  await emp.page.goto("/quiz");
  const card = cardOf(emp.page);
  await expect(card.getByText("Үг цуглуулж байна")).toBeVisible();
  await card.getByRole("button", { name: "Үг илгээх" }).click();

  const dialog = emp.page.getByRole("dialog");
  await expect(dialog.getByLabel(/^Үг \d+$/)).toHaveCount(4); // max 4
  await expect(dialog.getByText("Заавал", { exact: true })).toHaveCount(3); // min 3
  await expect(dialog.getByText("Нэмэлт", { exact: true })).toHaveCount(1);

  await dialog.getByLabel("Үг 1").fill("дэлхий");
  await dialog.getByLabel("Үг 2").fill("наран");
  await dialog.getByRole("button", { name: "Илгээх" }).click();
  await expect(dialog.getByRole("alert")).toContainText("3");

  await dialog.getByLabel("Үг 3").fill("sun");
  await dialog.getByRole("button", { name: "Илгээх" }).click();
  await expect(dialog.getByRole("alert")).toContainText("кирилл");

  await dialog.getByLabel("Үг 3").fill("одонт");
  await dialog.getByRole("button", { name: "Илгээх" }).click();
  await expect(dialog).toBeHidden();
  await expect(card.getByText("Таны илгээсэн: 3 үг")).toBeVisible();

  // sending words joined the puzzle
  const [joined] = await sql`select count(*)::int as n from wordsearch_participants where puzzle_id = ${puzzleId} and user_id = ${emp1Id}`;
  expect(joined.n).toBe(1);

  // the admin's review page refreshed by itself
  await expect(naran).toContainText("×2");
  await expect(admin.page.locator('tr[data-word="ДЭЛХИЙ"]')).toBeVisible();

  // a single decision reaches the participant's card live
  await admin.page.locator('tr[data-word="ДЭЛХИЙ"]').getByRole("button", { name: "Зөвшөөрөх" }).click();
  await expect(card.getByText("Зөвшөөрсөн 1")).toBeVisible();
  await expect(card.getByText("Хянагдаж байна 2")).toBeVisible();

  await emp.ctx.close();
  await admin.ctx.close();
});

test("RM-10b: үүсгэгч өөрөө үг илгээж, бүгдийг зөвшөөрөөд тор үүсгэж нийтэлнэ", async ({ browser }) => {
  const admin = await openAs(browser, "admin.a");
  const emp = await openAs(browser, "emp1.a");
  await emp.page.goto("/quiz");
  const card = cardOf(emp.page);
  await expect(card.getByText("Үг цуглуулж байна")).toBeVisible();

  await admin.page.goto(`/wordsearch/manage/${puzzleId}`);
  // the creator takes part: their own words from the review page
  await admin.page.getByRole("button", { name: "Миний үгс" }).click();
  const mine = admin.page.getByRole("dialog");
  for (const [i, w] of ["гэрэл", "мөнх", "цасан"].entries()) await mine.getByLabel(`Үг ${i + 1}`).fill(w);
  await mine.getByRole("button", { name: "Илгээх" }).click();
  await expect(mine).toBeHidden();
  await expect(admin.page.locator('tr[data-word="ЦАСАН"]')).toBeVisible();

  // approve everything still pending at once (ДЭЛХИЙ was approved in the previous test)
  await admin.page.getByRole("button", { name: /^Бүгдийг зөвшөөрөх \(5\)$/ }).click();
  await admin.page.getByRole("dialog").getByRole("button", { name: "Бүгдийг зөвшөөрөх" }).click();
  for (const w of ALL_WORDS) {
    await expect(admin.page.locator(`tr[data-word="${w}"]`).getByText("Зөвшөөрсөн")).toBeVisible();
  }
  await expect(card.getByText("Зөвшөөрсөн 3")).toBeVisible(); // live on the participant's card

  await admin.page.getByRole("button", { name: "Цуглуулга хааж тор үүсгэх" }).click();
  await admin.page.getByRole("dialog").getByRole("button", { name: "Тор үүсгэх" }).click();
  await expect(admin.page.getByText("Ноорог").first()).toBeVisible();
  await expect(card.getByText("Тор бэлтгэж байна", { exact: true })).toBeVisible(); // live: grid being prepared

  const [p] = await sql`select status from wordsearch_puzzles where id = ${puzzleId}`;
  expect(p.status).toBe("draft");
  const placed = await sql`select word from wordsearch_placements where puzzle_id = ${puzzleId} order by word`;
  expect(placed.map((r) => r.word)).toEqual(ALL_WORDS.slice().sort());

  // publish → the participant is already joined, no «Нэгдэх» press needed
  await admin.page.getByRole("button", { name: "Нийтлэх" }).click();
  await expect(card.getByText("Та нэгдсэн")).toBeVisible();
  await expect(card.getByRole("button", { name: "Нэгдэх" })).toHaveCount(0);

  await emp.ctx.close();
  await admin.ctx.close();
});

test("RM-10b: нэгдээгүй хэрэглэгч signals stream-д холбогдохгүй", async ({ browser }) => {
  // manager.a never joined this puzzle → no signal stream for it
  const { ctx, page } = await openAs(browser, "manager.a");
  const res = await page.request.get(`/api/wordsearch/signals?ids=${puzzleId}`);
  expect(res.status()).toBe(403);
  await ctx.close();
});
