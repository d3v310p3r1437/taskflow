/**
 * Phase 4.4b — public holidays per Хөдөлмөрийн тухай хууль 97.1 (LEAVE-003/007).
 *   1. insert the fixed law holidays missing for this year … 2030 (notably Наадам 7/10, added 2023)
 *   2. rename the wrong seed label "Их дэлхийн гэгээрэл" → "Бурхан багшийн Их дүйчин өдөр"
 *   3. list FUTURE lunar-holiday rows (Цагаан сар, Их дүйчин, Чингис хааны өдөр) — the old seed
 *      data was unverified (2026 Цагаан сар was 2 days off) → HR checks them; never changed here
 *   4. list not-finished approved leaves whose dates step 1 would move (HR confirms them in the
 *      app: /leave/requests); pending ones are recomputed when approved
 *
 *   npx tsx scripts/dry-run/holidays-4.4.ts            → READ-ONLY report (dev)
 *   npx tsx scripts/dry-run/holidays-4.4.ts --apply    → steps 1–2 (dev only)
 *   ALLOW_PROD_READONLY=1 …                            → production report; apply there with
 *                                                        docs/improvement/migrations/phase4-leave-schedule.sql
 */
import "dotenv/config";
import postgres from "postgres";
import { MN_FIXED_HOLIDAYS, MN_LUNAR_HOLIDAY_NAMES, RENAMED_HOLIDAYS } from "../../src/lib/mn-holiday-data";
import { computeHolidayRecalc } from "../../src/lib/leave/holiday-recalc";

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
const apply = process.argv.includes("--apply");
if (isProd && (apply || process.env.ALLOW_PROD_READONLY !== "1")) {
  console.error("refusing: production DB (report only, with ALLOW_PROD_READONLY=1)");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });
const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ulaanbaatar" }).format(new Date());
const firstYear = Number(today.slice(0, 4));
const years = Array.from({ length: 2030 - firstYear + 1 }, (_, i) => firstYear + i);

async function main() {
  const orgs = await sql<{ id: string; name: string }[]>`select id, name from organizations order by name`;
  const holidays = await sql<{ org: string; d: string; name: string }[]>`
    select organization_id as org, holiday_date::text as d, name from public_holidays`;
  const leaves = await sql<{ id: string; org: string; employee_id: string; start_date: string; end_date: string;
    work_days: number; early_terminated: boolean; person: string }[]>`
    select r.id, r.organization_id as org, r.employee_id, r.start_date::text, r.end_date::text, r.work_days,
           r.early_terminated, u.last_name || ' ' || u.first_name as person
    from annual_leave_requests r
    join employee_profiles ep on ep.id = r.employee_id join users u on u.id = ep.user_id
    where r.status = 'approved' and r.end_date >= ${today}::date`;

  console.log(`DB: ${url.host}${url.pathname} · өнөөдөр ${today}\n`);
  const toInsert: Array<{ org: string; d: string; name: string }> = [];
  for (const o of orgs) {
    const have = new Set(holidays.filter((h) => h.org === o.id).map((h) => h.d));
    const missing = years.flatMap((y) => MN_FIXED_HOLIDAYS.map((f) => ({ d: `${y}-${f.mmdd}`, name: f.name })))
      .filter((x) => x.d >= today && !have.has(x.d));
    for (const m of missing) toInsert.push({ org: o.id, ...m });
    const renames = holidays.filter((h) => h.org === o.id && RENAMED_HOLIDAYS[h.name]);
    const lunar = holidays.filter((h) => h.org === o.id && h.d >= today
      && [...MN_LUNAR_HOLIDAY_NAMES, ...Object.keys(RENAMED_HOLIDAYS)].some((n) => h.name.includes(n)));

    // approved leaves the new rows would move
    const after = new Set([...have, ...missing.map((m) => m.d)]);
    const moved = leaves.filter((l) => l.org === o.id).map((l) => ({
      l, patch: computeHolidayRecalc({ startDate: l.start_date, endDate: l.end_date, workDays: l.work_days, earlyTerminated: l.early_terminated },
        new Set([...after].filter((d) => d.startsWith(l.start_date.slice(0, 4))))),
    })).filter((x) => x.patch);

    console.log(`■ ${o.name}`);
    console.log(`  1. нэмэгдэх тогтмол баяр: ${missing.length}${missing.length ? " — " + missing.map((m) => m.d).join(", ") : ""}`);
    console.log(`  2. нэр засагдах: ${renames.length}${renames.length ? " — " + renames.map((r) => `${r.d} ${r.name}`).join(", ") : ""}`);
    console.log(`  3. ХН шалгах ирээдүйн билгийн тооллын баяр: ${lunar.length}`);
    for (const h of lunar) console.log(`       ${h.d} ${h.name}`);
    console.log(`  4. ХН баталгаажуулах батлагдсан амралт: ${moved.length}`);
    for (const { l, patch } of moved) console.log(`       ${l.person}: ${l.start_date}–${l.end_date} → ${JSON.stringify(patch)}`);
  }

  if (!apply) return;
  await sql.begin(async (tx) => {
    for (const r of toInsert) {
      await tx`insert into public_holidays (organization_id, holiday_date, name) values (${r.org}, ${r.d}::date, ${r.name})
               on conflict (organization_id, holiday_date) do nothing`;
    }
    for (const [from, to] of Object.entries(RENAMED_HOLIDAYS)) {
      await tx`update public_holidays set name = ${to} where name = ${from}`;
    }
  });
  console.log(`\n✅ ${toInsert.length} баяр нэмэгдэж, нэр засагдлаа. Батлагдсан амралтыг /leave/requests-д ХН баталгаажуулна.`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
