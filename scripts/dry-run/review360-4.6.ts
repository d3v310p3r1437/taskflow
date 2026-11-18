/**
 * Phase 4.6d / R360-003 (Q-15) — READ-ONLY report: what 360° results become hidden when an anonymous
 * group (peer / report) needs at least 3 answers (older cycles were created with min 2) and the
 * manager no longer counts toward the open-text gate. Results are computed on read; nothing is migrated.
 *
 *   npx tsx scripts/dry-run/review360-4.6.ts
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/review360-4.6.ts   (production, read-only)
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
  const cycles = await sql<{ org: string; title: string; status: string; min_responses: number }[]>`
    select o.name as org, c.title, c.status, c.min_responses
    from review_cycles c join organizations o on o.id = c.organization_id
    where c.min_responses < 3 order by o.name, c.created_at`;
  console.log(`DB: ${url.host}${url.pathname}\n`);
  console.log(`1. Босго 3-аас бага мөчлөг (тайланд 3 гэж үзнэ): ${cycles.length}`);
  for (const c of cycles) console.log(`   ${c.org} · "${c.title}" (${c.status}) min=${c.min_responses}`);

  const rows = await sql<{
    org: string; cycle: string; min_responses: number; subject: string;
    manager: number; peer: number; report: number;
  }[]>`
    select o.name as org, c.title as cycle, c.min_responses, u.last_name || ' ' || u.first_name as subject,
      count(*) filter (where a.relationship = 'manager' and a.status = 'submitted')::int as manager,
      count(*) filter (where a.relationship = 'peer'    and a.status = 'submitted')::int as peer,
      count(*) filter (where a.relationship = 'report'  and a.status = 'submitted')::int as report
    from review_subjects s
    join review_cycles c on c.id = s.cycle_id
    join organizations o on o.id = s.organization_id
    join users u on u.id = s.subject_user_id
    left join review_assignments a on a.subject_id = s.id
    where c.status = 'closed'
    group by o.name, c.id, s.id, u.last_name, u.first_name
    order by o.name, c.title, subject`;

  const changes: string[] = [];
  for (const r of rows) {
    const oldMin = r.min_responses, newMin = Math.max(r.min_responses, 3);
    const notes: string[] = [];
    for (const g of ["peer", "report"] as const) {
      if (r[g] >= oldMin && r[g] < newMin) notes.push(`${g} дундаж нуугдана (${r[g]} санал)`);
    }
    const oldText = r.manager + r.peer + r.report >= oldMin;
    const newText = r.peer >= newMin || r.report >= newMin;
    if (oldText && !newText) notes.push(`нэргүй сэтгэгдэл нуугдана (менежерийнх харагдана)`);
    if (notes.length) changes.push(`   ${r.org} · "${r.cycle}" · ${r.subject}: ${notes.join("; ")}`);
  }
  console.log(`\n2. Хаагдсан мөчлөгийн үр дүнд нуугдах хэсэг: ${changes.length} ажилтан`);
  for (const c of changes) console.log(c);

  const [pending] = await sql<{ n: number }[]>`
    select count(*)::int as n from review_assignments a
    join review_subjects s on s.id = a.subject_id join review_cycles c on c.id = s.cycle_id
    where c.status = 'closed' and a.status = 'pending'`;
  console.log(`\n3. Хаагдсан мөчлөгийн 'pending' санал (шинэ дүрмээр хаахад 'expired' болно; хуучныг өөрчлөхгүй): ${pending.n}`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
