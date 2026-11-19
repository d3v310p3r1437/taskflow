/**
 * Phase 4.8 — READ-ONLY report. Nothing is changed.
 *   1. FEED-005: existing duplicate auto posts (new_employee + promotion for the same person,
 *      same week) — reported only, not deleted (decision 3).
 *   2. FILE-003: folders that already hold the same file name more than once.
 *   3. FILE-002: ownerless folders/files (created_by / uploaded_by NULL) — now manageable by files:admin.
 *   4. ANN-007: announcements whose «Уншсан» count drops (reads by people outside the audience).
 *   5. Q-34: longest announcement / chat message (limits 20 000 / 5 000).
 *
 *   npx tsx scripts/dry-run/communication-4.8.ts
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/communication-4.8.ts   (production, read-only)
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
  console.log(`DB: ${url.host}${url.pathname}\n`);

  const dup = await sql<{ org: string; name: string; d1: string; d2: string }[]>`
    select o.name as org, u.last_name || ' ' || u.first_name as name, a.event_date::text as d1, b.event_date::text as d2
    from feed_posts a
    join feed_posts b on b.organization_id = a.organization_id and b.subject_user_id = a.subject_user_id
      and b.auto_type = 'promotion' and abs(b.event_date - a.event_date) <= 7
    join organizations o on o.id = a.organization_id join users u on u.id = a.subject_user_id
    where a.auto_type = 'new_employee'
    order by o.name`;
  console.log(`1. FEED-005 шинэ ажилтанд давхар гарсан «дэвшил» пост: ${dup.length} (устгахгүй)`);
  for (const d of dup) console.log(`   ${d.org} · ${d.name}: нэгдлээ ${d.d1}, дэвшил ${d.d2}`);

  const names = await sql<{ org: string; folder: string; name: string; n: number }[]>`
    select o.name as org, f.name as folder, rf.name, count(*)::int as n
    from repository_files rf join folders f on f.id = rf.folder_id join organizations o on o.id = rf.organization_id
    group by o.name, f.name, rf.folder_id, rf.name having count(*) > 1 order by o.name`;
  console.log(`\n2. FILE-003 нэг хавтаст давхар нэртэй файл: ${names.length}`);
  for (const r of names) console.log(`   ${r.org} · «${r.folder}» / ${r.name}: ${r.n}`);

  const [orph] = await sql<{ folders: number; files: number }[]>`
    select (select count(*)::int from folders where created_by is null) as folders,
           (select count(*)::int from repository_files where uploaded_by is null) as files`;
  console.log(`\n3. FILE-002 эзэнгүй хавтас: ${orph.folders}, файл: ${orph.files} (одоо files:admin удирдана)`);

  // 4. reads by non-audience users (direct members only; sub-unit flag is new so old rows = false)
  const reads = await sql<{ org: string; title: string; total: number; outside: number }[]>`
    select o.name as org, a.title, count(r.*)::int as total,
      count(r.*) filter (where not (
        a.audience_type = 'all'
        or (a.audience_type = 'units' and exists (select 1 from announcement_targets t join user_org_units uou
              on uou.org_unit_id = t.org_unit_id where t.announcement_id = a.id and uou.user_id = r.user_id))
        or (a.audience_type = 'users' and exists (select 1 from announcement_targets t
              where t.announcement_id = a.id and t.user_id = r.user_id))
      ))::int as outside
    from announcements a join announcement_reads r on r.announcement_id = a.id
    join organizations o on o.id = a.organization_id
    where not a.is_archived
    group by o.name, a.id, a.title
    having count(r.*) filter (where not (
        a.audience_type = 'all'
        or (a.audience_type = 'units' and exists (select 1 from announcement_targets t join user_org_units uou
              on uou.org_unit_id = t.org_unit_id where t.announcement_id = a.id and uou.user_id = r.user_id))
        or (a.audience_type = 'users' and exists (select 1 from announcement_targets t
              where t.announcement_id = a.id and t.user_id = r.user_id))
      )) > 0
    order by o.name`;
  console.log(`\n4. ANN-007 «Уншсан» тоо буурах зарлал: ${reads.length}`);
  for (const r of reads) console.log(`   ${r.org} · «${r.title}»: ${r.total} → ${r.total - r.outside}`);

  const [len] = await sql<{ ann: number | null; chat: number | null; chat_over: number }[]>`
    select (select max(length(content)) from announcements) as ann,
           (select max(length(content)) from chat_messages) as chat,
           (select count(*)::int from chat_messages where length(content) > 5000) as chat_over`;
  console.log(`\n5. Q-34 хамгийн урт: зарлал ${len.ann ?? 0} (≤20 000), чат ${len.chat ?? 0} (≤5 000; хэтэрсэн ${len.chat_over} — хуучин мөр уншигдана, зөвхөн шинэ бичилт хязгаарлагдана)`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
