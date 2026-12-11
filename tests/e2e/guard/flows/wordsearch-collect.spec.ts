import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, orgAId, E2E, type Sql } from "./_db";

// RM-10 (Q-59): participants propose 3–5 words while the puzzle is "collecting"; the admin sees
// the same word from several people as one row, approves it, and generating the grid saves the
// approved words to the word bank and moves the puzzle to "draft".
let sql: Sql;
let since: Date;
let puzzleId = "";
let adminId = "";
const title = `${E2E}${Date.now()} Үг цуглуулах`;
const WORDS = ["ДЭЛХИЙ", "НАРАН", "ОДОНТ"];

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const org = await orgAId(sql);
  const users = await sql`select id, email from users where email in ('admin.a@test.local','emp2.a@test.local')`;
  const id = (e: string) => users.find((u) => u.email === e)!.id as string;
  adminId = id("admin.a@test.local");
  const [p] = await sql`
    insert into wordsearch_puzzles (organization_id, title, grid_rows, grid_cols, language, status, word_source,
                                    grid_letters, created_by)
    values (${org}, ${title}, 15, 15, 'mn', 'collecting', 'collect', '[]'::jsonb, ${adminId})
    returning id`;
  puzzleId = p.id as string;
  // emp2 already proposed НАРАН → the admin sees it ×2 after emp1 submits
  await sql`insert into wordsearch_submissions (organization_id, puzzle_id, user_id, word, word_normalized)
            values (${org}, ${puzzleId}, ${id("emp2.a@test.local")}, 'наран', 'НАРАН')`;
});

test.afterAll(async () => {
  if (puzzleId) await sql`delete from wordsearch_puzzles where id = ${puzzleId}`; // submissions / placements cascade
  await sql`delete from wordsearch_words where category = 'Оролцогчдын үг' and created_by = ${adminId}
            and created_at >= ${since} and word_normalized in ${sql(WORDS)}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("RM-10: оролцогч 3–5 үг илгээнэ (дүрэм шалгана)", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto("/quiz");
  const card = page.getByRole("heading", { name: title }).locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
  await expect(card.getByText("Үг цуглуулж байна")).toBeVisible();
  await card.getByRole("button", { name: "Үг илгээх" }).click();

  const dialog = page.getByRole("dialog");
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

  const rows = await sql`select word_normalized, status from wordsearch_submissions
                         where puzzle_id = ${puzzleId} and user_id = (select id from users where email = 'emp1.a@test.local')
                         order by word_normalized`;
  expect(rows.map((r) => [r.word_normalized, r.status])).toEqual([
    ["ДЭЛХИЙ", "pending"], ["НАРАН", "pending"], ["ОДОНТ", "pending"],
  ]);
  await ctx.close();
});

test("RM-10: админ нэгтгэсэн үгийг зөвшөөрч, тор үүсгэнэ", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(`/wordsearch/manage/${puzzleId}`);

  const naran = page.locator('tr[data-word="НАРАН"]');
  await expect(naran).toContainText("×2");
  for (const w of WORDS) {
    const row = page.locator(`tr[data-word="${w}"]`);
    await row.getByRole("button", { name: "Зөвшөөрөх" }).click();
    await expect(row.getByText("Зөвшөөрсөн")).toBeVisible();
  }

  await page.getByRole("button", { name: "Цуглуулга хааж тор үүсгэх" }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByLabel("Мөрийн тоо")).toHaveValue("6");
  await dialog.getByRole("button", { name: "Тор үүсгэх" }).click();
  await expect(page.getByText("Ноорог").first()).toBeVisible();

  const [p] = await sql`select status, grid_rows, jsonb_array_length(grid_letters) as n from wordsearch_puzzles where id = ${puzzleId}`;
  expect(p).toMatchObject({ status: "draft", grid_rows: 6, n: 6 });
  const placed = await sql`select word from wordsearch_placements where puzzle_id = ${puzzleId} order by word`;
  expect(placed.map((r) => r.word)).toEqual(WORDS.slice().sort());
  const bank = await sql`select word_normalized from wordsearch_words
                         where category = 'Оролцогчдын үг' and word_normalized in ${sql(WORDS)}`;
  expect(bank).toHaveLength(3);

  // the collection is over: the participant can no longer submit
  await expect.poll(async () => {
    const [a] = await sql`select count(*)::int as n from audit_logs where action = 'wordsearch_puzzle.collection_closed'
                          and target_id = ${puzzleId}`;
    return a.n;
  }).toBe(1);
  await ctx.close();
});
