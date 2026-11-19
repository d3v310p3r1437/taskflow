/**
 * Phase 4.5 / MEET-003 (Q-04/Q-05) + Q-45: READ-ONLY report of how displayed meeting scores change.
 *
 * Nothing is migrated: meeting averages are computed on read. This shows, per meeting, the old
 * average (unevaluated = 0, over all targets) next to the new one (evaluated targets only), the
 * Top-10 eligibility change (≥3 evaluated), and the count of dead "approved" target rows.
 *
 *   npx tsx scripts/dry-run/meeting-scores-4.5.ts
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/meeting-scores-4.5.ts   (production, read-only)
 *
 * Run before the schema change (deleted_at columns) as well — it does not reference them.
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
const TOP_MIN = 3;

async function main() {
  const meetings = await sql<{
    org: string; title: string; meeting_date: string; targets: number; evaluated: number;
    old_avg: number | null; new_avg: number | null;
  }[]>`
    select o.name as org, m.title, m.meeting_date::text,
      count(t.id)::int as targets,
      count(t.id) filter (where t.status = 'evaluated' and t.score is not null)::int as evaluated,
      case when count(t.id) = 0 then null
        else round(sum(coalesce(t.score, 0))::numeric / count(t.id))::int end as old_avg,
      round(avg(t.score) filter (where t.status = 'evaluated' and t.score is not null))::int as new_avg
    from meetings m
    join organizations o on o.id = m.organization_id
    left join meeting_assignments a on a.meeting_id = m.id
    left join meeting_assignment_targets t on t.assignment_id = a.id
    group by o.name, m.id
    order by o.name, m.meeting_date desc`;

  const people = await sql<{ org: string; name: string; targets: number; evaluated: number; old_avg: number; new_avg: number | null }[]>`
    select o.name as org, u.last_name || ' ' || u.first_name as name,
      count(*)::int as targets,
      count(*) filter (where t.status = 'evaluated' and t.score is not null)::int as evaluated,
      round(sum(coalesce(t.score, 0))::numeric / count(*))::int as old_avg,
      round(avg(t.score) filter (where t.status = 'evaluated' and t.score is not null))::int as new_avg
    from meeting_assignment_targets t
    join users u on u.id = t.assignee_user_id
    join organizations o on o.id = t.organization_id
    group by o.name, u.id
    order by o.name, name`;

  const [approved] = await sql<{ n: number }[]>`
    select count(*)::int as n from meeting_assignment_targets where status = 'approved' or approved_at is not null`;
  const [staleScore] = await sql<{ n: number }[]>`
    select count(*)::int as n from meeting_assignment_targets where status <> 'evaluated' and score is not null`;

  console.log(`DB: ${url.host}${url.pathname}\n`);
  const changed = meetings.filter((m) => m.old_avg !== m.new_avg);
  console.log(`1. Хурлын дундаж (хуучин: үнэлэгдээгүй=0 → шинэ: зөвхөн үнэлэгдсэн): ${meetings.length} хурал, өөрчлөгдөх ${changed.length}`);
  for (const m of changed) {
    console.log(`   ${m.org} · ${m.meeting_date} "${m.title}": ${m.old_avg ?? "—"} → ${m.new_avg ?? "—"}  (үнэлэгдсэн ${m.evaluated}/${m.targets})`);
  }

  const peopleChanged = people.filter((p) => p.old_avg !== p.new_avg);
  console.log(`\n2. Хариуцагчийн дундаж (дашбоард): ${people.length} хүн, өөрчлөгдөх ${peopleChanged.length}`);
  for (const p of peopleChanged) {
    console.log(`   ${p.org} · ${p.name}: ${p.old_avg} → ${p.new_avg ?? "—"}  (үнэлэгдсэн ${p.evaluated}/${p.targets})`);
  }
  const dropped = people.filter((p) => p.evaluated < TOP_MIN);
  console.log(`\n3. Шилдэг-10-ын шалгуур (үнэлэгдсэн ≥${TOP_MIN}): жагсаалтаас хасагдах ${dropped.length} хүн`);
  for (const p of dropped) console.log(`   ${p.org} · ${p.name}: үнэлэгдсэн ${p.evaluated}`);

  console.log(`\n4. Q-45 'approved' төлөв/approved_at-тай мөр: ${approved.n} (0 байх ёстой)`);
  console.log(`5. evaluated биш боловч score үлдсэн мөр: ${staleScore.n} (шинэ томьёо тооцохгүй)`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
