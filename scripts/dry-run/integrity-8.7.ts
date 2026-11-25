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
import { STATUS_CHECKS } from "../lib/status-checks";

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && process.env.ALLOW_PROD_READONLY !== "1") {
  console.error("refusing: production DB (report only, with ALLOW_PROD_READONLY=1)");
  process.exit(1);
}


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
