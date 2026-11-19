/**
 * Phase 4.6e / BADGE-001 — READ-ONLY report:
 *   1. automatic-badge tiers with a threshold below 1 (they no longer award; fix in Settings)
 *   2. employee badges whose current tier has a threshold below 1 — likely awarded to everyone by the
 *      0-threshold bug. The user decides per badge whether to revoke them (Settings → «Цол буцаах»).
 * Nothing is changed by this script.
 *
 *   npx tsx scripts/dry-run/badges-4.6.ts
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/badges-4.6.ts   (production, read-only)
 */
import "dotenv/config";
import postgres from "postgres";

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && process.env.ALLOW_PROD_READONLY !== "1") {
  console.error("refusing: production DB (report only, with ALLOW_PROD_READONLY=1)");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

async function main() {
  const tiers = await sql<{ org: string; badge: string; source: string; tier_level: number; tier: string; threshold: string }[]>`
    select o.name as org, d.name as badge, d.metric_source as source, t.tier_level, t.name as tier, t.threshold_value::text as threshold
    from badge_tiers t
    join badge_definitions d on d.id = t.badge_definition_id
    join organizations o on o.id = t.organization_id
    where t.threshold_value < 1 and d.metric_source = 'auto' -- manual badges are awarded by hand
    order by o.name, d.name, t.tier_level`;
  console.log(`DB: ${url.host}${url.pathname}\n`);
  console.log(`1. Босго < 1 түвшин: ${tiers.length}`);
  for (const t of tiers) console.log(`   ${t.org} · "${t.badge}" (${t.source}) түвшин ${t.tier_level} "${t.tier}": босго ${t.threshold}`);

  const awards = await sql<{ org: string; badge: string; tier: string; holders: number; sample: string[] }[]>`
    select o.name as org, d.name as badge, t.name as tier, count(*)::int as holders,
      (array_agg(u.last_name || ' ' || u.first_name order by u.last_name))[1:5] as sample
    from employee_badges eb
    join badge_definitions d on d.id = eb.badge_definition_id
    join badge_tiers t on t.badge_definition_id = eb.badge_definition_id and t.tier_level = eb.tier_level
    join organizations o on o.id = eb.organization_id
    join users u on u.id = eb.user_id
    where d.metric_source = 'auto' and t.threshold_value < 1
    group by o.name, d.name, t.name
    order by o.name, d.name`;
  const total = awards.reduce((s, a) => s + a.holders, 0);
  console.log(`\n2. 0 босготой түвшнээр олгогдсон автомат цол: ${total} (цол тус бүрээр)`);
  for (const a of awards) console.log(`   ${a.org} · "${a.badge}" — "${a.tier}": ${a.holders} ажилтан (жишээ: ${a.sample.join(", ")})`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
