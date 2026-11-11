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
