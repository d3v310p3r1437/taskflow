/**
 * Backfill = catalog sync: permissions + default roles from src/lib/rbac/catalog.ts
 * (rules in scripts/lib/rbac-sync.ts). Idempotent — a second run changes nothing.
 * Preview first: npx tsx scripts/dry-run/rbac-catalog-sync.ts
 *
 * Usage:  npx tsx scripts/backfill-permissions.ts
 */
import "dotenv/config";
import postgres from "postgres";
import { applyRbacSync, formatPlan, isEmptyPlan, planRbacSync } from "./lib/rbac-sync";

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

async function main() {
  const plan = await planRbacSync(sql);
  if (isEmptyPlan(plan)) {
    console.log("ℹ️  Эрх, дүрүүд каталогтой нийцсэн — өөрчлөлт алга.");
    return;
  }
  console.log(formatPlan(plan));
  await applyRbacSync(sql, plan);
  console.log("\n✅ Хэрэгжлээ. Dev сервер дахин эхлүүлнэ үү.");
}

main()
  .catch((err) => { console.error("Алдаа:", err); process.exitCode = 1; })
  .finally(() => sql.end());
