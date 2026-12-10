import "dotenv/config";
import postgres from "postgres";

export const E2E = "E2E·";
export const stamp = () => `${E2E}${Date.now()}`;

export type Sql = postgres.Sql;

/** Guard: only ever the isolated dev DB (never production :5432). */
export function connect(): Sql {
  const url = process.env.DATABASE_URL ?? "";
  if (!/:5434\//.test(url) || /\/taskflow(\?|$)/.test(url)) throw new Error("flows: DATABASE_URL must be the dev DB (:5434)");
  return postgres(url, { max: 1 });
}

/** DB-clock timestamp taken at test start; side-effect rows (notifications, audit, feed) newer than this belong to the run. */
export async function runStart(sql: Sql): Promise<Date> {
  const [r] = await sql`select now() as t`;
  return r.t as Date;
}

/**
 * Deletes side-effect rows created by this run in the two seeded test orgs.
 * Only this suite runs against the DB at that time (workers=1), seed rows are older than `since`.
 */
export async function cleanSideEffects(sql: Sql, since: Date) {
  const orgs = sql`(select id from organizations where slug in ('taskflow-demo','test-org-b'))`;
  await sql`delete from notifications where created_at >= ${since} and organization_id in ${orgs}`;
  await sql`delete from audit_logs where created_at >= ${since} and organization_id in ${orgs}`;
}

/**
 * Removes E2E· data left behind by an interrupted run (afterAll never ran). Called once by
 * guard-setup before any test, so a killed run can't break the next one.
 */
export async function purgeE2E(sql: Sql) {
  const like = E2E + "%";
  await sql`delete from announcements where title like ${like}`;
  await sql`delete from annual_leave_requests where reason like ${like}`;
  await sql`delete from meetings where title like ${like}`;
  await sql`delete from service_requests where title like ${like}`;
  await sql`delete from surveys where title like ${like}`;
  await sql`delete from user_delegations where note like ${like}`;
  await sql`delete from tasks where title like ${like}`;
  await sql`delete from crosswords where title like ${like}`;
  await sql`delete from crossword_questions where question like ${like}`;
  await sql`delete from wordsearch_found_words where attempt_id in (select a.id from wordsearch_attempts a join wordsearch_puzzles p on p.id = a.puzzle_id where p.title like ${like})`;
  await sql`delete from wordsearch_puzzles where title like ${like}`;
  await sql`delete from wordsearch_words where category like ${like}`;
  const users = await sql`select id from users where email like 'e2e.%@test.local'`;
  if (users.length > 0) {
    const ids = users.map((u) => u.id as string);
    await sql`delete from employee_profiles where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
}

export async function orgAId(sql: Sql): Promise<string> {
  const [o] = await sql`select id from organizations where slug = 'taskflow-demo'`;
  return o.id as string;
}

import type { Browser, Page } from "@playwright/test";
import { asUser } from "../fixtures";

/**
 * Pages under a loading.tsx boundary (RM-15) stream: React parks the finished page in a hidden
 * `<div hidden id="S:…">` outside <main> and reveals it up to ~300ms after "load" (React 19 throttles
 * reveals). Meanwhile every text is in the DOM twice, so `getByText` right after `goto` hit strict-mode
 * violations on CI. Make `goto` wait until those segments are swapped in (bounded; never fails a test).
 */
function settleStreamedSegments(page: Page) {
  const goto = page.goto.bind(page);
  page.goto = async (...args: Parameters<Page["goto"]>) => {
    const res = await goto(...args);
    await page
      .waitForFunction(() => !document.querySelector('div[hidden][id^="S:"]'), undefined, { timeout: 5_000 })
      .catch(() => {});
    return res;
  };
}

/** Signed-in context + page with a bounded action timeout (a missing control fails in 15s, not at the 120s test limit). */
export async function openAs(browser: Browser, user: string) {
  const ctx = await asUser(browser, user);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  settleStreamedSegments(page);
  return { ctx, page };
}
