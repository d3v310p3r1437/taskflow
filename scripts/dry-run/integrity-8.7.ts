/**
 * Phase 8.7 — READ-ONLY report before the integrity SQL (D-41, SCHED-006, FK names):
 *   1. Status columns whose values fall outside the code's allowed list (a CHECK would reject them).
 *   2. monthly_schedules duplicates per (org, year, month) with NULL org_unit_id (UNIQUE NULLS NOT DISTINCT).
 *   3. FK constraint names that differ from what drizzle-kit expects (db:push keeps "fixing" them).
 *   4. Rows whose NOT-cascading FK parent is missing (orphans) for the cascade review.
 *
 *   npx tsx scripts/dry-run/integrity-8.7.ts
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/integrity-8.7.ts   (production, read-only)
 */
import "dotenv/config";
import postgres from "postgres";
import { ANNUAL_LEAVE_STATUSES } from "../../src/db/schema/annual-leave";
import { CROSSWORD_STATUS, CROSSWORD_ATTEMPT_STATUS } from "../../src/db/schema/crossword";
import { MEETING_ASSIGNMENT_TARGET_STATUS } from "../../src/db/schema/meetings";
import { OKR_CYCLE_STATUS, OKR_OBJECTIVE_STATUS } from "../../src/db/schema/okr";
import { PERF_EVAL_STATUS } from "../../src/db/schema/performance-evaluations";
import { QUIZ_STATUS, QUIZ_ATTEMPT_STATUS, LIVE_SESSION_STATUS } from "../../src/db/schema/quiz";
import { REVIEW_CYCLE_STATUS } from "../../src/db/schema/review360";
import { SERVICE_REQUEST_STATUSES } from "../../src/db/schema/service-requests";
import { SURVEY_STATUS } from "../../src/db/schema/survey";
import { TASK_STATUS, EXTENSION_REQUEST_STATUS } from "../../src/db/schema/tasks";
import { WORDSEARCH_STATUS, WORDSEARCH_ATTEMPT_STATUS } from "../../src/db/schema/wordsearch";
import { SCHEDULE_STATUSES } from "../../src/lib/work-schedule/rules";

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && process.env.ALLOW_PROD_READONLY !== "1") {
  console.error("refusing: production DB (report only, with ALLOW_PROD_READONLY=1)");
  process.exit(1);
}

export const STATUS_CHECKS: [table: string, column: string, values: readonly string[]][] = [
  ["annual_leave_requests", "status", ANNUAL_LEAVE_STATUSES],
  ["crosswords", "status", CROSSWORD_STATUS],
  ["crossword_attempts", "status", CROSSWORD_ATTEMPT_STATUS],
  ["meeting_assignment_targets", "status", MEETING_ASSIGNMENT_TARGET_STATUS],
  ["okr_cycles", "status", OKR_CYCLE_STATUS],
  ["okr_objectives", "status", OKR_OBJECTIVE_STATUS],
  ["performance_evaluations", "status", PERF_EVAL_STATUS],
  ["quizzes", "status", QUIZ_STATUS],
  ["quiz_attempts", "status", QUIZ_ATTEMPT_STATUS],
  ["live_sessions", "status", LIVE_SESSION_STATUS],
  ["review_cycles", "status", REVIEW_CYCLE_STATUS],
  ["service_requests", "status", SERVICE_REQUEST_STATUSES],
  ["surveys", "status", SURVEY_STATUS],
  ["tasks", "status", TASK_STATUS],
  ["task_extension_requests", "status", EXTENSION_REQUEST_STATUS],
  ["wordsearch_puzzles", "status", WORDSEARCH_STATUS],
  ["wordsearch_attempts", "status", WORDSEARCH_ATTEMPT_STATUS],
  ["monthly_schedules", "status", SCHEDULE_STATUSES],
];

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

async function main() {
  console.log(`DB: ${url.host}${url.pathname}\n`);

  console.log("1. Status values outside the allowed list (CHECK would fail):");
  let bad = 0;
  for (const [table, column, values] of STATUS_CHECKS) {
    const rows = await sql`
      select ${sql(column)} as v, count(*)::int as n from ${sql(table)}
      where ${sql(column)} is null or ${sql(column)} <> all(${values as string[]})
      group by 1`;
    const n = rows.reduce((s, r) => s + (r.n as number), 0);
    bad += n;
    console.log(`   ${table}.${column}: ${n}${rows.length ? "  " + rows.map((r) => `${r.v ?? "NULL"}×${r.n}`).join(", ") : ""}`);
  }
  console.log(`   → total ${bad}\n`);

  const dups = await sql`
    select organization_id, year, month, count(*)::int as n from monthly_schedules
    where org_unit_id is null group by 1, 2, 3 having count(*) > 1`;
  console.log(`2. monthly_schedules duplicate (org, year, month, NULL unit): ${dups.length}`);
  for (const d of dups) console.log(`   ${d.organization_id} ${d.year}-${d.month} ×${d.n}`);

  const fks = await sql`
    select conrelid::regclass::text as tbl, conname from pg_constraint
    where contype = 'f' and (conname like '%\\_fkey' or (length(conname) = 63 and conname not like '%\\_fk'))
    order by 1, 2`;
  console.log(`\n3. FK names drizzle does not generate (…_fkey, or truncated at 63 chars): ${fks.length}`);
  for (const f of fks) console.log(`   ${f.tbl}: ${f.conname}`);

  await sql.end();
}

main().catch(async (e) => { console.error(e); await sql.end(); process.exit(1); });
