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
  await sql`delete from business_trips where destination like ${like}`;
  await sql`delete from policies where title like ${like}`;
  await sql`delete from petitions where subject like ${like}`;
  await sql`delete from hse_inspections where location like ${like}`;
  await sql`delete from hse_checklists where title like ${like}`;
  await sql`delete from hse_reports where location like ${like}`;
  await sql`delete from petition_topics where name like ${like}`;
  await sql`delete from organizations where name like ${like}`;
  await sql`delete from crosswords where title like ${like}`;
  await sql`delete from crossword_questions where question like ${like}`;
  await sql`delete from wordsearch_found_words where attempt_id in (select a.id from wordsearch_attempts a join wordsearch_puzzles p on p.id = a.puzzle_id where p.title like ${like})`;
  await sql`delete from wordsearch_puzzles where title like ${like}`;
  await sql`delete from wordsearch_words where category like ${like}`;
  const users = await sql`select id from users where email like 'e2e.%@test.local'`;
  if (users.length > 0) {
    const ids = users.map((u) => u.id as string);
    await sql`delete from business_trips where requested_by in ${sql(ids)} or id in (select trip_id from business_trip_members where user_id in ${sql(ids)})`;
    await sql`delete from hse_inspections where inspector_id in ${sql(ids)}`;
    await sql`delete from hse_reports where reported_by in ${sql(ids)} or investigator_id in ${sql(ids)} or id in (select report_id from hse_actions where assignee_id in ${sql(ids)} or verified_by in ${sql(ids)} or created_by in ${sql(ids)})`;
    await sql`delete from petitions where registered_by in ${sql(ids)} or assignee_id in ${sql(ids)} or subject_user_id in ${sql(ids)}`;
    await sql`delete from attendance_corrections where user_id in ${sql(ids)}`;
    await sql`delete from attendance_punches where user_id in ${sql(ids)}`;
    await sql`delete from employee_profiles where user_id in ${sql(ids)}`;
    await sql`delete from users where id in ${sql(ids)}`;
  }
}

export async function orgAId(sql: Sql): Promise<string> {
  const [o] = await sql`select id from organizations where slug = 'taskflow-demo'`;
  return o.id as string;
}

import type { Browser } from "@playwright/test";
import { asUser } from "../fixtures";

/** Signed-in context + page with a bounded action timeout (a missing control fails in 15s, not at the 120s test limit). */
export async function openAs(browser: Browser, user: string) {
  const ctx = await asUser(browser, user);
  const page = await ctx.newPage();
  page.setDefaultTimeout(15_000);
  return { ctx, page };
}
