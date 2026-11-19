/**
 * Phase 4.4a — READ-ONLY impact report of the leave-rule changes (no data is written; entitlement
 * is computed on the fly, so the change takes effect with the deploy):
 *   - LEAVE-002: service months count the last day (01-01 → 12-31 = 12) and adjacent jobs merge
 *   - ХТХ 99.5/99.6: extra days by COMPLETED years ("6 дахь жилийн эхнээс" = 5 years done)
 *   - ХТХ 99.4: under-18 employees get the 20-day base automatically (birth date)
 *   - LEAVE-001: the right arises after 6 months (was 10)
 *
 *   npx tsx scripts/dry-run/leave-entitlement-4.4.ts            → dev DB
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/leave-entitlement-4.4.ts  → production (read-only)
 *
 * The "before" numbers use frozen copies of the pre-4.4 functions (scripts/dry-run/_legacy).
 */
import "dotenv/config";
import postgres from "postgres";
import { calcServiceDuration } from "../../src/lib/utils/service-duration";
import { calcLeaveEntitlement } from "../../src/lib/utils/leave-entitlement";
import { calcServiceDuration as oldServiceDuration } from "./_legacy/service-duration.pre44";
import { calcLeaveEntitlement as oldEntitlement } from "./_legacy/leave-entitlement.pre44";
import { isMinorOn, tenureEligibleFrom } from "../../src/lib/leave/eligibility";

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && process.env.ALLOW_PROD_READONLY !== "1") {
  console.error("refusing: production DB (report only, with ALLOW_PROD_READONLY=1)");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

const ubToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar" }).format(new Date());
const year = Number(ubToday.slice(0, 4));

type P = {
  id: string; org: string; name: string; work_condition: string | null; leave_extra_days: number | null;
  is_disabled_or_minor: boolean | null; birth_date: string | null; disabled_in_year: boolean; earliest_apt: string | null;
};

async function main() {
  const people = await sql<P[]>`
    select ep.id, o.name as org, u.last_name || ' ' || u.first_name as name,
           ep.work_condition, ep.leave_extra_days, ep.is_disabled_or_minor, ep.birth_date::text,
           exists (select 1 from employee_disability_records d where d.employee_id = ep.id
                   and d.start_date <= ${`${year}-12-31`}::date
                   and (d.end_date is null or d.end_date >= ${`${year}-01-01`}::date)) as disabled_in_year,
           (select min(a.appointed_date)::text from employee_appointments a
             where a.employee_id = ep.id and a.organization_id = ep.organization_id) as earliest_apt
    from employee_profiles ep
    join users u on u.id = ep.user_id
    join organizations o on o.id = ep.organization_id
    where u.is_active and ep.profile_status <> 'archive'
    order by o.name, name`;

  const ids = people.map((p) => p.id);
  const hist = ids.length ? await sql`select employee_id, start_date::text as "startDate", end_date::text as "endDate",
      is_current as "isCurrent", is_internal as "isInternal", position_category as "positionCategory"
      from employment_history where employee_id in ${sql(ids)}` : [];
  const apts = ids.length ? await sql`select employee_id, appointed_date::text as "appointedDate", end_date::text as "endDate",
      is_current as "isCurrent", appointment_subtype as "appointmentSubtype"
      from employee_appointments where employee_id in ${sql(ids)}` : [];

  const changed: string[] = [];
  const tenure: string[] = [];
  let total = 0, plus = 0, minus = 0;
  for (const p of people) {
    total++;
    const h = hist.filter((r) => r.employee_id === p.id) as never[];
    const a = apts.filter((r) => r.employee_id === p.id) as never[];
    const oldYears = Math.floor(oldServiceDuration(h, a).totalServiceMonths / 12);
    const newYears = Math.floor(calcServiceDuration(h, a).totalServiceMonths / 12);
    const cond = (p.work_condition ?? "normal") as "normal" | "harmful";
    const oldBase = (p.is_disabled_or_minor ?? false) || p.disabled_in_year;
    const newBase = oldBase || isMinorOn(p.birth_date, ubToday);
    const before = oldEntitlement(oldYears, cond, oldBase, p.leave_extra_days ?? 0);
    const after = calcLeaveEntitlement(newYears, cond, newBase, p.leave_extra_days ?? 0);
    if (before !== after) {
      if (after > before) plus++; else minus++;
      const why = [
        oldYears !== newYears ? `стаж ${oldYears}→${newYears} жил` : null,
        newBase !== oldBase ? "18 нас хүрээгүй (суурь 20)" : null,
        oldYears === newYears && newBase === oldBase ? "нэмэгдлийн босго (99.5)" : null,
      ].filter(Boolean).join(", ");
      changed.push(`   ${p.org}: ${p.name} — ${before} → ${after} өдөр (${why})`);
    }
    if (p.earliest_apt) {
      const old10 = (() => { const d = new Date(p.earliest_apt + "T00:00:00"); d.setMonth(d.getMonth() + 10);
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; })();
      const new6 = tenureEligibleFrom(p.earliest_apt);
      if (new6 <= ubToday && old10 > ubToday) tenure.push(`   ${p.org}: ${p.name} — ажилд орсон ${p.earliest_apt}, одоо эрхтэй (өмнө нь ${old10}-нд)`);
    }
  }

  console.log(`DB: ${url.host}${url.pathname} · ${year} он · өнөөдөр ${ubToday}\n`);
  console.log(`Идэвхтэй ажилтан: ${total}`);
  console.log(`1. ${year} оны амралтын эрх өөрчлөгдөх: ${changed.length} (нэмэгдэх ${plus}, буурах ${minus})`);
  for (const c of changed) console.log(c);
  console.log(`2. 6 сарын дүрмээр одоо эрх үүссэн (өмнө нь 10 сар хүлээх байсан): ${tenure.length}`);
  for (const t of tenure) console.log(t);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
