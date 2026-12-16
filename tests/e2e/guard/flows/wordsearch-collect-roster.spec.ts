import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, orgAId, E2E, type Sql } from "./_db";

// Backlog 2026-12-16: while a word search collects words, the admin sees who may send words and who
// has / hasn't (enough), filters the list, and reminds those who haven't — once per cooldown.
let sql: Sql;
let since: Date;
let puzzleId = "";
const title = `${E2E}${Date.now()} Үг цуглуулах — оролцогчид`;
const name = { emp1: "", emp2: "" };
const id = { admin: "", emp1: "", emp2: "" };

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const org = await orgAId(sql);
  const people = await sql`select id, email, last_name, first_name from users
                           where email in ('admin.a@test.local','emp1.a@test.local','emp2.a@test.local')`;
  const by = (e: string) => people.find((u) => u.email === e)!;
  id.admin = by("admin.a@test.local").id as string;
  id.emp1 = by("emp1.a@test.local").id as string;
  id.emp2 = by("emp2.a@test.local").id as string;
  name.emp1 = `${by("emp1.a@test.local").last_name} ${by("emp1.a@test.local").first_name}`.trim();
  name.emp2 = `${by("emp2.a@test.local").last_name} ${by("emp2.a@test.local").first_name}`.trim();
  // audience "all" (default): every active user of the org is on the roster
  const [p] = await sql`
    insert into wordsearch_puzzles (organization_id, title, grid_rows, grid_cols, language, status, word_source,
                                    grid_letters, created_by, collect_min_words, collect_max_words)
    values (${org}, ${title}, 15, 15, 'mn', 'collecting', 'collect', '[]'::jsonb, ${id.admin}, 3, 5)
    returning id`;
  puzzleId = p.id as string;
  for (const w of ["НАРАН", "САРАН", "ОДОНТ"]) {
    await sql`insert into wordsearch_submissions (organization_id, puzzle_id, user_id, word, word_normalized)
              values (${org}, ${puzzleId}, ${id.emp2}, ${w.toLowerCase()}, ${w})`;
  }
  await sql`insert into wordsearch_submissions (organization_id, puzzle_id, user_id, word, word_normalized)
            values (${org}, ${puzzleId}, ${id.emp1}, 'гэрэл', 'ГЭРЭЛ')`;
});

test.afterAll(async () => {
  if (puzzleId) await sql`delete from wordsearch_puzzles where id = ${puzzleId}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("оролцогчдын жагсаалт: бүрэн / дутуу / илгээгээгүй, шүүлтүүр, хайлт", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(`/wordsearch/manage/${puzzleId}`);
  const roster = page.getByRole("region", { name: /Оролцогчид/ });
  await expect(roster.getByRole("heading", { name: /Оролцогчид/ })).toContainText("(2/");
  const list = roster.getByRole("list", { name: "Оролцогчдын жагсаалт" });
  await expect(list.getByRole("listitem").filter({ hasText: name.emp2 })).toContainText("3/5");
  await expect(list.getByRole("listitem").filter({ hasText: name.emp2 })).toContainText("Бүрэн");
  await expect(list.getByRole("listitem").filter({ hasText: name.emp1 })).toContainText("Дутуу");

  await roster.getByRole("button", { name: /^Илгээгээгүй/ }).click();
  await expect(list.getByRole("listitem").filter({ hasText: name.emp2 })).toHaveCount(0);
  await expect(list.getByRole("listitem").first()).toContainText("Илгээгээгүй");

  await roster.getByRole("button", { name: /^Бүгд \(/ }).click();
  await roster.getByLabel("Оролцогч хайх").fill(name.emp1);
  await expect(list.getByRole("listitem")).toHaveCount(1);
  await ctx.close();
});

test("сануулах: нэг хүнд тусад нь, дараа нь бүгдэд — нэг хүнд 10 минутад 1", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(`/wordsearch/manage/${puzzleId}`);
  const roster = page.getByRole("region", { name: /Оролцогчид/ });
  const list = roster.getByRole("list", { name: "Оролцогчдын жагсаалт" });
  const sent = (uid: string) => sql`select count(*)::int as n from notifications
    where user_id = ${uid} and title = 'Үг олдогт үгээ илгээнэ үү' and created_at >= ${since}`.then((r) => r[0].n as number);

  // done people have no bell; the admin gets none for themself
  await expect(list.getByRole("button", { name: `${name.emp2}-д сануулах` })).toHaveCount(0);
  const bulk = roster.getByRole("button", { name: /^Бүгдэд сануулах/ });
  const before = Number((await bulk.textContent())!.match(/\((\d+)\)/)![1]);

  // one person
  await list.getByRole("button", { name: `${name.emp1}-д сануулах` }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Илгээх" }).click();
  await expect(page.getByText(`${name.emp1}-д сануулга илгээлээ.`)).toBeVisible();
  const emp1Row = list.getByRole("listitem").filter({ hasText: name.emp1 });
  await expect(emp1Row.getByText(/Сүүлд сануулсан/)).toBeVisible();
  await expect(emp1Row.getByRole("button", { name: /-д сануулах$/ })).toBeDisabled();
  await expect(bulk).toContainText(`(${before - 1})`);
  await expect.poll(() => sent(id.emp1)).toBe(1);

  // everyone due — emp1 (just reminded) and emp2 (done) are skipped
  await bulk.click();
  await page.getByRole("dialog").getByRole("button", { name: "Илгээх" }).click();
  await expect(page.getByText(`${before - 1} хүнд сануулга илгээлээ.`)).toBeVisible();
  await expect(bulk).toBeDisabled();
  // count only this puzzle's reminders (other runs may write the same title)
  await expect.poll(async () => (await sql`select count(*)::int as n from notifications
    where title = 'Үг олдогт үгээ илгээнэ үү' and created_at >= ${since} and body like ${"%" + title + "%"}`)[0].n).toBe(before);
  expect(await sent(id.emp1)).toBe(1);
  expect(await sent(id.emp2)).toBe(0);
  expect(await sent(id.admin)).toBe(0);
  await ctx.close();
});
