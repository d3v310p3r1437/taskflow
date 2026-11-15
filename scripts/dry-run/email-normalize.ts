/**
 * Phase 4.2 / AUTH-006: store user e-mails trimmed and lower-cased (Better-Auth looks them up
 * lower-cased, so "Bat@x.mn" cannot sign in, and "bat@x.mn" / "Bat@x.mn" can coexist).
 *
 *   npx tsx scripts/dry-run/email-normalize.ts           → READ-ONLY report
 *   npx tsx scripts/dry-run/email-normalize.ts --apply   → normalize (refused while duplicates exist)
 *
 * Production: report only with ALLOW_PROD_READONLY=1; --apply is never allowed there from this
 * script (run docs/improvement/migrations/phase4-email-normalize.sql after review instead).
 */
import "dotenv/config";
import postgres from "postgres";

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
const apply = process.argv.includes("--apply");
if (isProd && (apply || process.env.ALLOW_PROD_READONLY !== "1")) {
  console.error("refusing: production DB (report only, with ALLOW_PROD_READONLY=1)");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

async function main() {
  const changes = await sql<{ id: string; email: string; normalized: string; org: string | null }[]>`
    select u.id, u.email, lower(trim(u.email)) as normalized, o.name as org
    from users u left join organizations o on o.id = u.organization_id
    where u.email <> lower(trim(u.email)) order by o.name, u.email`;
  const dups = await sql<{ normalized: string; n: number; emails: string[] }[]>`
    select lower(trim(email)) as normalized, count(*)::int as n, array_agg(email order by email) as emails
    from users group by lower(trim(email)) having count(*) > 1`;

  console.log(`DB: ${url.host}${url.pathname}\n`);
  console.log(`1. Нормчлох имэйл: ${changes.length}`);
  for (const c of changes) console.log(`   ${c.org ?? "(org-гүй)"}: "${c.email}" → "${c.normalized}"`);
  console.log(`2. Нормчилсны дараа давхардах: ${dups.length}`);
  for (const d of dups) console.log(`   ${d.normalized}: ${d.emails.join(", ")}`);

  if (!apply) return;
  if (dups.length > 0) {
    console.error("\nrefusing --apply: resolve the duplicates above first (decide which account stays).");
    process.exitCode = 1;
    return;
  }
  const res = await sql`update users set email = lower(trim(email)), updated_at = now() where email <> lower(trim(email))`;
  console.log(`\n✅ ${res.count} мөр нормчлогдлоо.`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
