import { test, expect } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, orgAId, E2E, type Sql } from "./_db";

// RM-13 / RM-14: the organiser sees the live game progress (rows, statuses, a player's found
// words, per-word counts) from the puzzle's SSE stream.
let sql: Sql;
let since: Date;
let puzzleId = "";
const title = `${E2E}${Date.now()} Үг олдог`;

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  sql = connect();
  since = await runStart(sql);
  const org = await orgAId(sql);
  const users = await sql`select id, email from users where email in ('admin.a@test.local','emp1.a@test.local','emp2.a@test.local')`;
  const id = (e: string) => users.find((u) => u.email === e)!.id as string;
  const admin = id("admin.a@test.local");

  const words = await sql`
    insert into wordsearch_words (organization_id, category, language, word, word_normalized, created_by)
    values (${org}, ${E2E + "ангилал"}, 'mn', 'НАР', 'НАР', ${admin}), (${org}, ${E2E + "ангилал"}, 'mn', 'САР', 'САР', ${admin})
    returning id, word`;
  const grid = [["Н", "А", "Р"], ["С", "А", "Р"], ["Б", "В", "Г"]];
  // Registration closed in the past → phase "playing"
  const [p] = await sql`
    insert into wordsearch_puzzles (organization_id, title, grid_rows, grid_cols, language, status, grid_letters,
                                    registration_opens_at, registration_closes_at, created_by)
    values (${org}, ${title}, 3, 3, 'mn', 'published', ${sql.json(grid)}, now() - interval '2 hours', now() - interval '1 hour', ${admin})
    returning id`;
  puzzleId = p.id as string;
  const placements = await sql`
    insert into wordsearch_placements (organization_id, puzzle_id, word_id, placed, start_row, start_col, dr, dc, word)
    values (${org}, ${puzzleId}, ${words[0].id}, true, 0, 0, 0, 1, 'НАР'),
           (${org}, ${puzzleId}, ${words[1].id}, true, 1, 0, 0, 1, 'САР')
    returning id, word`;
  const nar = placements.find((x) => x.word === "НАР")!.id;
  const sar = placements.find((x) => x.word === "САР")!.id;

  for (const u of [id("emp1.a@test.local"), id("emp2.a@test.local")]) {
    await sql`insert into wordsearch_participants (puzzle_id, organization_id, user_id) values (${puzzleId}, ${org}, ${u})`;
  }
  // emp1: playing, 1/2 found; emp2: finished with every word
  const [a1] = await sql`
    insert into wordsearch_attempts (puzzle_id, organization_id, user_id, started_at, found_words_count, total_words_count, status)
    values (${puzzleId}, ${org}, ${id("emp1.a@test.local")}, now() - interval '5 minutes', 1, 2, 'in_progress') returning id`;
  const [a2] = await sql`
    insert into wordsearch_attempts (puzzle_id, organization_id, user_id, started_at, submitted_at, score, found_words_count, total_words_count, status)
    values (${puzzleId}, ${org}, ${id("emp2.a@test.local")}, now() - interval '6 minutes', now() - interval '4 minutes', 95, 2, 2, 'submitted') returning id`;
  await sql`insert into wordsearch_found_words (attempt_id, organization_id, placement_id) values
            (${a1.id}, ${org}, ${nar}), (${a2.id}, ${org}, ${nar}), (${a2.id}, ${org}, ${sar})`;
});

test.afterAll(async () => {
  if (puzzleId) {
    await sql`delete from wordsearch_found_words where attempt_id in (select id from wordsearch_attempts where puzzle_id = ${puzzleId})`;
    await sql`delete from wordsearch_puzzles where id = ${puzzleId}`; // placements / participants / attempts cascade
  }
  await sql`delete from wordsearch_words where category = ${E2E + "ангилал"}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

test("RM-13/14: админ тоглолтын явцыг live харна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "admin.a");
  await page.goto(`/wordsearch/manage/${puzzleId}`);
  const section = page.getByRole("region", { name: "Тоглолтын явц" });
  await expect(section).toBeVisible();

  // Rows arrive with the stream's first `leaderboard` event (order = score; not asserted here)
  const rows = section.locator("tbody > tr");
  await expect(rows).toHaveCount(2);
  const finished = rows.filter({ hasText: "Сүх Номин" });
  const playing = rows.filter({ hasText: "Болд Анар" });
  await expect(finished).toContainText("✓ Бүгд");
  await expect(finished).toContainText("Дуусгасан");
  await expect(finished).toContainText("2/2");
  await expect(playing).toContainText("1/2");
  await expect(playing).not.toContainText("Дуусгасан");
  await expect(playing).not.toContainText("✓ Бүгд");

  // A player's found words on demand
  await playing.getByRole("button", { name: /Болд Анар/ }).click();
  const list = section.getByRole("list", { name: "Болд Анар — олсон үгс" });
  await expect(list.getByRole("listitem")).toHaveText(["НАР"]);

  // Per-word counts (word_progress): НАР found by 2 of 2, САР by 1 of 2
  const perWord = section.getByRole("list", { name: "Үг бүрийн явц" }).getByRole("listitem");
  await expect(perWord.filter({ hasText: "НАР" })).toContainText("2/2");
  await expect(perWord.filter({ hasText: "САР" })).toContainText("1/2");
  await ctx.close();
});

test("RM-13: тоглогч админы явцын хуудас руу орж чадахгүй", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto(`/wordsearch/manage/${puzzleId}`);
  await expect(page).toHaveURL(/\/forbidden/);
  await ctx.close();
});
