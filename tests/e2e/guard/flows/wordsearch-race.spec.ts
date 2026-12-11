import { test, expect, type Page } from "@playwright/test";
import { openAs, connect, runStart, cleanSideEffects, orgAId, E2E, type Sql } from "./_db";

// RM-08 (U-16): race mode — a word belongs to whoever finds it first; the rest see who took it,
// and the game ends for everyone once every word is taken.
let sql: Sql;
let since: Date;
let puzzleId = "";
let emp1AttemptId = "";
let emp2AttemptId = "";
const title = `${E2E}${Date.now()} Уралдаант үг олдог`;
const category = `${E2E}race-ангилал`;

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
    values (${org}, ${category}, 'mn', 'НАР', 'НАР', ${admin}), (${org}, ${category}, 'mn', 'САР', 'САР', ${admin})
    returning id, word`;
  const grid = [["Н", "А", "Р"], ["С", "А", "Р"], ["Б", "В", "Г"]];
  const [p] = await sql`
    insert into wordsearch_puzzles (organization_id, title, grid_rows, grid_cols, language, status, mode, grid_letters,
                                    registration_opens_at, registration_closes_at, created_by)
    values (${org}, ${title}, 3, 3, 'mn', 'published', 'race', ${sql.json(grid)}, now() - interval '2 hours', now() - interval '1 hour', ${admin})
    returning id`;
  puzzleId = p.id as string;
  const placements = await sql`
    insert into wordsearch_placements (organization_id, puzzle_id, word_id, placed, start_row, start_col, dr, dc, word)
    values (${org}, ${puzzleId}, ${words.find((w) => w.word === "НАР")!.id}, true, 0, 0, 0, 1, 'НАР'),
           (${org}, ${puzzleId}, ${words.find((w) => w.word === "САР")!.id}, true, 1, 0, 0, 1, 'САР')
    returning id, word`;
  const nar = placements.find((x) => x.word === "НАР")!.id;

  for (const u of [id("emp1.a@test.local"), id("emp2.a@test.local")]) {
    await sql`insert into wordsearch_participants (puzzle_id, organization_id, user_id) values (${puzzleId}, ${org}, ${u})`;
  }
  const [a1] = await sql`
    insert into wordsearch_attempts (puzzle_id, organization_id, user_id, total_words_count)
    values (${puzzleId}, ${org}, ${id("emp1.a@test.local")}, 2) returning id`;
  // emp2 already took НАР
  const [a2] = await sql`
    insert into wordsearch_attempts (puzzle_id, organization_id, user_id, found_words_count, total_words_count)
    values (${puzzleId}, ${org}, ${id("emp2.a@test.local")}, 1, 2) returning id`;
  await sql`insert into wordsearch_found_words (attempt_id, organization_id, placement_id, race_claim) values (${a2.id}, ${org}, ${nar}, true)`;
  emp1AttemptId = a1.id as string;
  emp2AttemptId = a2.id as string;
});

test.afterAll(async () => {
  if (puzzleId) {
    await sql`delete from wordsearch_found_words where attempt_id in (select id from wordsearch_attempts where puzzle_id = ${puzzleId})`;
    await sql`delete from wordsearch_puzzles where id = ${puzzleId}`; // placements / participants / attempts cascade
  }
  await sql`delete from wordsearch_words where category = ${category}`;
  await cleanSideEffects(sql, since);
  await sql.end();
});

async function drag(page: Page, from: [number, number], to: [number, number]) {
  const cell = (r: number, c: number) => page.locator(`[data-row="${r}"][data-col="${c}"]`);
  const a = await cell(...from).boundingBox();
  const b = await cell(...to).boundingBox();
  if (!a || !b) throw new Error("cell not rendered");
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 4 });
  await page.mouse.up();
}

test("RM-08: авагдсан үг бусдад нэртэй харагдана, бүх үг авагдмагц тоглолт дуусна", async ({ browser }) => {
  const { ctx, page } = await openAs(browser, "emp1.a");
  await page.goto(`/wordsearch/${puzzleId}/play?a=${emp1AttemptId}`);
  await expect(page.getByText(/Уралдаант горим/)).toBeVisible();
  await expect(page.getByText("Та 0 үг авсан · 1 үг үлдсэн")).toBeVisible();

  // НАР was taken by emp2 (Сүх Номин) before this player arrived
  await expect(page.getByTitle("С.Номин авсан")).toBeVisible();

  // Drawing it anyway gives no points — the player is told who was first
  await drag(page, [0, 0], [0, 2]);
  await expect(page.getByText("«НАР» үгийг С.Номин түрүүлж авсан.")).toBeVisible();

  // САР is the last free word: taking it ends the race for everyone → result page
  await drag(page, [1, 0], [1, 2]);
  await page.waitForURL(new RegExp(`/wordsearch/attempts/${emp1AttemptId}$`));
  await expect(page.getByText("Авсан үг")).toBeVisible();
  await expect(page.getByTitle("С.Номин авсан")).toBeVisible();
  await ctx.close();

  // Closed by the server; both scores = claimed words (1 each); emp2 finished automatically
  const [puzzle] = await sql`select status from wordsearch_puzzles where id = ${puzzleId}`;
  expect(puzzle.status).toBe("closed");
  const attempts = await sql`select id, status, score, auto_finished from wordsearch_attempts where puzzle_id = ${puzzleId}`;
  const byId = (x: string) => attempts.find((a) => a.id === x)!;
  expect(byId(emp1AttemptId)).toMatchObject({ status: "submitted", score: 1 });
  expect(byId(emp2AttemptId)).toMatchObject({ status: "submitted", score: 1, auto_finished: true });
  const claims = await sql`
    select count(*)::int as n from wordsearch_found_words f join wordsearch_placements p on p.id = f.placement_id
    where p.puzzle_id = ${puzzleId} and f.race_claim`;
  expect(claims[0].n).toBe(2);
});
