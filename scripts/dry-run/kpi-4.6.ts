/**
 * Phase 4.6b — READ-ONLY report of the KPI rule changes (KPI scores are computed on read; nothing
 * is migrated, the change takes effect with the deploy):
 *   1. KPI-001 / Q-09: each KPI counts at most 120% in the total — employees whose total changes
 *      (current month, quarter and year), and employees whose applicable weights do not sum to 100.
 *   2. KPI-002 / Q-10: manual values whose period is not a whole month / quarter / year — they never
 *      match a standard view; HR fixes them by hand (re-enter for the right cycle, then delete).
 *
 *   npx tsx scripts/dry-run/kpi-4.6.ts
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/kpi-4.6.ts   (production, read-only)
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
  // the app modules open their own pool from DATABASE_URL — import after the guard above
  const { computeUsersKpi } = await import("../../src/lib/kpi/compute");
  const { computePeriodDates } = await import("../../src/lib/utils/period");
  const { isStandardKpiPeriod } = await import("../../src/lib/kpi/period");
  // RM-07 (D-52): the KPI metrics read RLS stage-3 tables (tasks, meeting targets, schedule) through
  // the routed `db`, which has no organization outside a request — run each org in its scope.
  const { asOrg } = await import("../../src/db/org-routing");

  const ub = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar" }).format(new Date());
  const year = Number(ub.slice(0, 4));
  const month = Number(ub.slice(5, 7));
  const periods = [
    { label: `${year}-${String(month).padStart(2, "0")} сар`, ...computePeriodDates("month", year, month) },
    { label: `${year} Q${Math.ceil(month / 3)}`, ...computePeriodDates("quarter", year, Math.ceil(month / 3)) },
    { label: `${year} он`, ...computePeriodDates("year", year) },
  ];

  console.log(`DB: ${url.host}${url.pathname}\n`);
  const orgs = await sql<{ id: string; name: string }[]>`select id, name from organizations order by name`;

  console.log("1. KPI-001: нийт оноо өөрчлөгдөх (хуучин: хязгааргүй → шинэ: KPI бүр ≤120%)");
  let changed = 0;
  const weightIssues = new Map<string, string>();
  for (const org of orgs) {
    const users = await sql<{ id: string; name: string }[]>`
      select u.id, u.last_name || ' ' || u.first_name as name from users u
      where u.organization_id = ${org.id} and u.is_active order by name`;
    const names = new Map(users.map((u) => [u.id, u.name]));
    for (const p of periods) {
      const summaries = await asOrg(org.id, () =>
        computeUsersKpi({ orgId: org.id, userIds: users.map((u) => u.id), periodStart: p.periodStart, periodEnd: p.periodEnd }));
      for (const [uid, s] of summaries) {
        if (s.weightWarning) weightIssues.set(`${org.name} · ${names.get(uid)}`, String(s.weightSum));
        let ws = 0, wt = 0;
        for (const it of s.items) if (it.fulfillmentPct != null && it.weight > 0) { ws += it.fulfillmentPct * it.weight; wt += it.weight; }
        const old = wt > 0 ? Math.round((ws / wt) * 10) / 10 : null;
        if (old !== s.totalScore) {
          changed++;
          console.log(`   ${org.name} · ${names.get(uid)} · ${p.label}: ${old ?? "—"}% → ${s.totalScore ?? "—"}%`);
        }
      }
    }
  }
  console.log(`   нийт өөрчлөгдөх: ${changed}`);

  console.log(`\n   Жингийн нийлбэр ≠ 100 (анхааруулга гарна): ${weightIssues.size}`);
  for (const [k, v] of weightIssues) console.log(`   ${k}: Σжин=${v}`);

  const values = await sql<{ org: string; kpi: string; name: string; period_start: string; period_end: string; actual: string }[]>`
    select o.name as org, d.name as kpi, u.last_name || ' ' || u.first_name as name,
      v.period_start::text, v.period_end::text, v.actual_value::text as actual
    from kpi_values v
    join kpi_definitions d on d.id = v.kpi_definition_id
    join organizations o on o.id = v.organization_id
    join users u on u.id = v.user_id
    order by o.name, v.period_start`;
  const bad = values.filter((v) => !isStandardKpiPeriod(v.period_start, v.period_end));
  console.log(`\n2. KPI-002: стандарт бус хугацаатай гар утга: ${bad.length} / ${values.length}`);
  for (const v of bad) console.log(`   ${v.org} · ${v.kpi} · ${v.name}: ${v.period_start} — ${v.period_end} = ${v.actual}`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(async () => { await sql.end(); process.exit(); });
