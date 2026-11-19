/**
 * Phase 4.1 dry-run (READ-ONLY): what syncing the permission catalog would change
 * (scripts/lib/rbac-sync.ts). Apply with: npx tsx scripts/backfill-permissions.ts
 * Usage: npx tsx scripts/dry-run/rbac-catalog-sync.ts
 * Refuses the production DB unless ALLOW_PROD_READONLY=1 (it only runs SELECTs).
 */
import "dotenv/config";
import postgres from "postgres";
import { formatPlan, isEmptyPlan, planRbacSync } from "../lib/rbac-sync";

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && process.env.ALLOW_PROD_READONLY !== "1") {
  console.error("refusing: production DB (set ALLOW_PROD_READONLY=1 to run this read-only report)");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

async function main() {
  await sql`set session characteristics as transaction read only`;
  const plan = await planRbacSync(sql);
  console.log(`DB: ${url.host}${url.pathname}\n`);
  console.log(isEmptyPlan(plan) ? "Өөрчлөлт алга (каталогтой нийцсэн)." : formatPlan(plan));
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
