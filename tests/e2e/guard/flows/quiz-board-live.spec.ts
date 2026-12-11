import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, orgAId, E2E, type Sql } from "./_db";

// «Миний тест» realtime: a word search published while the employee has /quiz open appears there
// (and in the bell count) without a reload — notify() → user stream → useLiveRefresh.
let sql: Sql;
let since: Date;
let puzzleId = "";
const title = `${E2E}${Date.now()} Шууд самбар`;
const category = E2E + "самбар";

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const org = await orgAId(sql);
  const [admin] = await sql`select id from users where email = 'admin.a@test.local'`;
  const [w] = await sql`
    insert into wordsearch_words (organization_id, category, language, word, word_normalized, created_by)
    values (${org}, ${category}, 'mn', 'НАР', 'НАР', ${admin.id}) returning id`;
  const [p] = await sql`
    insert into wordsearch_puzzles (organization_id, title, grid_rows, grid_cols, language, status, grid_letters, created_by)
    values (${org}, ${title}, 3, 3, 'mn', 'draft', ${sql.json([["Н", "А", "Р"], ["Б", "В", "Г"], ["Д", "Е", "Ж"]])}, ${admin.id})
    returning id`;
  puzzleId = p.id as string;
  await sql`
    insert into wordsearch_placements (organization_id, puzzle_id, word_id, placed, start_row, start_col, dr, dc, word)
    values (${org}, ${puzzleId}, ${w.id}, true, 0, 0, 0, 1, 'НАР')`;
});

test.afterAll(async () => {
  if (puzzleId) await sql`delete from wordsearch_puzzles where id = ${puzzleId}`;
  await sql`delete from wordsearch_words where category = ${category}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("«Миний тест»: нийтэлсэн үг олдог дахин ачаалахгүйгээр гарч ирнэ", async ({ browser }) => {
  const [{ n: unread }] = await sql`
    select count(*)::int as n from notifications
    where user_id = (select id from users where email = 'emp1.a@test.local') and is_read = false`;
  const bellLabel = (n: number) => (n > 0 ? `Мэдэгдэл, уншаагүй ${n > 99 ? "99+" : n}` : "Мэдэгдэл");

  const emp = await openAs(browser, "emp1.a");
  await emp.page.goto("/quiz");
  await expect(emp.page.getByRole("heading", { name: "Миний тест" })).toBeVisible();
  await expect(emp.page.getByText(title)).toHaveCount(0);
  const bell = emp.page.getByRole("button", { name: /^Мэдэгдэл/ });
  await expect(bell).toHaveAttribute("aria-label", bellLabel(unread)); // initial count loaded

  const admin = await openAs(browser, "admin.a");
  await admin.page.goto(`/wordsearch/manage/${puzzleId}`);
  await admin.page.getByRole("button", { name: "Нийтлэх" }).click();

  // no reload / navigation on the employee's page
  await expect(emp.page.getByRole("heading", { name: title })).toBeVisible({ timeout: 15_000 });
  if (unread < 99) await expect(bell).toHaveAttribute("aria-label", bellLabel(unread + 1));

  await admin.ctx.close();
  await emp.ctx.close();
});
