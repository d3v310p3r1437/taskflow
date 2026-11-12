/**
 * Phase 3.2 dry-run (READ-ONLY): what the RBAC migration would change.
 *   1. duplicate role_permissions (role_id, permission_id)   → kept once (UNIQUE)
 *   2. duplicate user_roles (user_id, role_id)               → kept once (UNIQUE)
 *   3. cross-org user_roles (role org ≠ user org, Q-24)      → removed
 *   4. user_roles.org_unit_id set (Q-20: column dropped)     → must be 0 before the drop
 *   5. org roles holding platform keys (AUTH-004)            → reported only
 *   6. org-admin roles missing default permissions (EVAL-007)→ backfill candidates
 * Usage: npx tsx scripts/dry-run/rbac-integrity.ts
 * Refuses the production DB unless ALLOW_PROD_READONLY=1 (it only runs SELECTs).
 */
import "dotenv/config";
import postgres from "postgres";
import { ORG_ADMIN_PERMISSION_KEYS } from "../../src/lib/default-roles";
import { PLATFORM_PERMISSION_KEYS } from "../../src/lib/rbac/catalog";

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && process.env.ALLOW_PROD_READONLY !== "1") {
  console.error("refusing: production DB (set ALLOW_PROD_READONLY=1 to run this read-only report)");
  process.exit(1);
}

const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

async function main() {
  // Every statement below runs with read-only transaction characteristics.
  await sql`set session characteristics as transaction read only`;
  const dupRp = await sql`
    select role_id, permission_id, count(*)::int as n from role_permissions
    group by role_id, permission_id having count(*) > 1`;
  const dupUr = await sql`
    select user_id, role_id, count(*)::int as n from user_roles
    group by user_id, role_id having count(*) > 1`;
  const crossOrg = await sql`
    select ur.id, u.email, u.organization_id as user_org, r.name as role, r.organization_id as role_org
    from user_roles ur join users u on u.id = ur.user_id join roles r on r.id = ur.role_id
    where r.organization_id is not null and r.organization_id <> u.organization_id`;
  const [{ has }] = await sql`select exists (select 1 from information_schema.columns where table_name = 'user_roles' and column_name = 'org_unit_id') as has`;
  const scoped = has ? await sql`select count(*)::int as n from user_roles where org_unit_id is not null` : [{ n: "column already dropped" }];
  const platform = await sql`
    select r.name as role, o.name as org, p.key from role_permissions rp
    join roles r on r.id = rp.role_id join permissions p on p.id = rp.permission_id
    left join organizations o on o.id = r.organization_id
    where r.organization_id is not null and p.key in ${sql([...PLATFORM_PERMISSION_KEYS])}`;
  const missing = await sql`
    select o.name as org, array_agg(k.key order by k.key) as missing
    from roles r join organizations o on o.id = r.organization_id
    cross join unnest(${ORG_ADMIN_PERMISSION_KEYS as string[]}::text[]) as k(key)
    where r.name = 'org-admin'
      and not exists (select 1 from role_permissions rp join permissions p on p.id = rp.permission_id
                      where rp.role_id = r.id and p.key = k.key)
    group by o.name order by o.name`;

  const dupRpExtra = dupRp.reduce((a, r) => a + r.n - 1, 0);
  const dupUrExtra = dupUr.reduce((a, r) => a + r.n - 1, 0);
  console.log(`DB: ${url.host}${url.pathname}\n`);
  console.log(`1. role_permissions duplicates: ${dupRp.length} pairs, ${dupRpExtra} extra rows to delete`);
  console.log(`2. user_roles duplicates:       ${dupUr.length} pairs, ${dupUrExtra} extra rows to delete`);
  console.log(`3. cross-org user_roles (Q-24): ${crossOrg.length} rows to delete`);
  for (const r of crossOrg) console.log(`     ${r.email}: role "${r.role}" (role org ${r.role_org} ≠ user org ${r.user_org})`);
  console.log(`4. user_roles.org_unit_id set:  ${scoped[0].n} (must be 0 to drop the column)`);
  console.log(`5. org roles with platform keys: ${platform.length}`);
  for (const r of platform) console.log(`     ${r.org} / ${r.role}: ${r.key}`);
  console.log(`6. org-admin roles missing default permissions: ${missing.length} orgs`);
  for (const r of missing) console.log(`     ${r.org}: ${(r.missing as string[]).join(", ")}`);
}

main().finally(() => sql.end());
