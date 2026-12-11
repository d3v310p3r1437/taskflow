/**
 * RM-08 (U-16): race mode — one claim per placement, enforced by the DB
 * (wordsearch_found_words_race_claim_uniq, partial on race_claim), not by app logic alone.
 * Two connections claim the same placement at the same moment: exactly one row survives; the loser's
 * insert is a no-op (ON CONFLICT DO NOTHING). Classic finds (race_claim = false) are unaffected.
 */
import postgres from "postgres";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const ownerUrl = process.env.DATABASE_URL!;
{
  const u = new URL(ownerUrl);
  if ((u.port || "5432") === "5432" || u.pathname === "/taskflow") throw new Error("refusing: production DB");
}
const a = postgres(ownerUrl, { max: 1, onnotice: () => {} });
const b = postgres(ownerUrl, { max: 1, onnotice: () => {} });

let orgId = "";
let puzzleId = "";
let wordId = "";
let placementId = "";
const attempts: string[] = [];

beforeAll(async () => {
  const users = await a`
    select u.id, u.organization_id as org from users u
    join organizations o on o.id = u.organization_id
    where o.slug = 'taskflow-demo' and u.is_active order by u.email limit 3`;
  expect(users.length, "seeded users").toBe(3);
  orgId = users[0].org;
  [{ id: wordId }] = await a`
    insert into wordsearch_words (organization_id, category, language, word, word_normalized, created_by)
    values (${orgId}, 'E2E·race', 'mn', 'МОД', 'МОД', ${users[0].id}) returning id`;
  [{ id: puzzleId }] = await a`
    insert into wordsearch_puzzles (organization_id, title, grid_rows, grid_cols, language, status, mode, grid_letters, created_by)
    values (${orgId}, 'E2E·race test', 3, 3, 'mn', 'published', 'race',
            ${a.json([["М", "О", "Д"], ["А", "Б", "В"], ["Г", "Е", "Ж"]])}, ${users[0].id}) returning id`;
  [{ id: placementId }] = await a`
    insert into wordsearch_placements (organization_id, puzzle_id, word_id, placed, word, start_row, start_col, dr, dc)
    values (${orgId}, ${puzzleId}, ${wordId}, true, 'МОД', 0, 0, 0, 1) returning id`;
  for (const u of users) {
    const [{ id }] = await a`
      insert into wordsearch_attempts (puzzle_id, organization_id, user_id, total_words_count)
      values (${puzzleId}, ${orgId}, ${u.id}, 1) returning id`;
    attempts.push(id);
  }
});

afterAll(async () => {
  if (puzzleId) await a`delete from wordsearch_puzzles where id = ${puzzleId}`; // attempts and their found words cascade; placements next
  if (wordId) await a`delete from wordsearch_words where id = ${wordId}`;
  await a.end();
  await b.end();
});

const claim = (db: postgres.Sql | postgres.TransactionSql, attemptId: string) => db`
  insert into wordsearch_found_words (attempt_id, organization_id, placement_id, race_claim)
  values (${attemptId}, ${orgId}, ${placementId}, true)
  on conflict do nothing returning id`;

describe("wordsearch race claims (RM-08)", () => {
  it("two simultaneous claims of one placement → exactly one row", async () => {
    // Both transactions insert before either commits: the second blocks on the unique index and,
    // once the first commits, resolves to a no-op.
    const [ra, rb] = await Promise.all([
      a.begin(async (tx) => { const r = await claim(tx, attempts[0]); await tx`select pg_sleep(0.2)`; return r; }),
      b.begin(async (tx) => { await tx`select pg_sleep(0.05)`; return claim(tx, attempts[1]); }),
    ]);
    expect(ra.length + rb.length).toBe(1);
    const rows = await a`select attempt_id from wordsearch_found_words where placement_id = ${placementId} and race_claim`;
    expect(rows.map((r) => r.attempt_id)).toEqual([attempts[0]]);
  });

  it("a later claim by a third player is a no-op", async () => {
    expect(await claim(a, attempts[2])).toHaveLength(0);
  });

  it("classic finds of the same placement are not limited", async () => {
    const r = await a`
      insert into wordsearch_found_words (attempt_id, organization_id, placement_id)
      values (${attempts[1]}, ${orgId}, ${placementId}), (${attempts[2]}, ${orgId}, ${placementId})
      returning id`;
    expect(r).toHaveLength(2);
  });
});
