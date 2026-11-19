/**
 * Phase 4.3 / HR-009 (Q-37): `hunii_oron_tur` is a new hire's main (only) appointment, so the
 * person must have a primary unit in user_org_units. Until now the code treated it as secondary,
 * so such people have no primary unit and fall out of every unit-scoped view.
 *
 *   npx tsx scripts/dry-run/hr-009-hunii-oron-tur.ts           → READ-ONLY report
 *   npx tsx scripts/dry-run/hr-009-hunii-oron-tur.ts --apply   → insert the missing primary rows (case A only)
 *
 * Cases (current hunii_oron_tur appointment with a unit, linked user):
 *   A  no primary user_org_units row          → insert primary (unit, position), is_manager=false
 *   B  primary row already on the same unit   → nothing to do
 *   C  primary row on another unit            → conflict, reported only (HR decides)
 *   D  person also has another current primary appointment (undsen/geree/turshilt/NULL) → conflict, reported only
 *
 * Production: report only with ALLOW_PROD_READONLY=1; --apply is never allowed there from this
 * script (run docs/improvement/migrations/phase4-hr.sql after review instead).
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

type Row = {
  appointment_id: string; user_id: string; person: string; org: string;
  org_unit_id: string; unit: string | null; position_id: string | null; position: string | null;
  primary_units: string[] | null; other_primary_apts: number;
};

async function main() {
  const rows = await sql<Row[]>`
    select ea.id as appointment_id, ep.user_id, u.last_name || ' ' || u.first_name as person, o.name as org,
           ea.org_unit_id, ou.name as unit, ea.position_id, p.name as position,
           (select array_agg(uou.org_unit_id::text) from user_org_units uou
             where uou.user_id = ep.user_id and uou.is_primary) as primary_units,
           (select count(*)::int from employee_appointments ea2
             where ea2.employee_id = ea.employee_id and ea2.is_current and ea2.id <> ea.id
               and (ea2.appointment_subtype is null or ea2.appointment_subtype in ('undsen','geree','turshilt'))) as other_primary_apts
    from employee_appointments ea
    join employee_profiles ep on ep.id = ea.employee_id
    join users u on u.id = ep.user_id
    join organizations o on o.id = ea.organization_id
    left join org_units ou on ou.id = ea.org_unit_id
    left join positions p on p.id = ea.position_id
    where ea.is_current and ea.appointment_subtype = 'hunii_oron_tur' and ea.org_unit_id is not null
    order by o.name, person`;

  const caseOf = (r: Row) =>
    r.other_primary_apts > 0 ? "D"
    : !r.primary_units?.length ? "A"
    : r.primary_units.includes(r.org_unit_id) ? "B" : "C";

  console.log(`DB: ${url.host}${url.pathname}\n`);
  console.log(`Одоогийн hunii_oron_tur томилгоо (нэгжтэй): ${rows.length}`);
  for (const k of ["A", "B", "C", "D"] as const) {
    const list = rows.filter((r) => caseOf(r) === k);
    const title = { A: "үндсэн нэгж нэмэгдэнэ", B: "өөрчлөлтгүй", C: "зөрчил — өөр нэгж үндсэн (гараар)", D: "зөрчил — өөр үндсэн томилгоотой (гараар)" }[k];
    console.log(`  ${k} (${title}): ${list.length}`);
    for (const r of list) console.log(`     ${r.org}: ${r.person} → ${r.unit ?? "?"} / ${r.position ?? "—"}`);
  }

  if (!apply) return;
  const toInsert = rows.filter((r) => caseOf(r) === "A");
  await sql.begin(async (tx) => {
    for (const r of toInsert) {
      await tx`
        insert into user_org_units (user_id, org_unit_id, position_id, is_primary, is_manager)
        select ${r.user_id}, ${r.org_unit_id}, ${r.position_id}, true, false
        where not exists (select 1 from user_org_units where user_id = ${r.user_id} and is_primary)`;
    }
  });
  console.log(`\n✅ ${toInsert.length} үндсэн нэгж нэмэгдлээ.`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
