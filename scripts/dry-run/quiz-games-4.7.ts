/**
 * Phase 4.7 — READ-ONLY report for docs/improvement/migrations/phase4-quiz.sql. Nothing is changed.
 *   1. QUIZ-005 backfill: finished attempt rows that get a snapshot; attempts whose backfilled
 *      points sum differs from the stored max_score (stored score is NOT changed — Q-14).
 *   2. QUIZ-013: attempts that passed only because the percentage was rounded up (report only).
 *   3. QUIZ-008: published compliance quizzes — audience type, and active users who are NOT in
 *      quiz_targets (new hires). "all" quizzes become dynamic; others keep their snapshot.
 *   4. CW-002: in_progress attempts on closed crosswords (finished with 0 points).
 *   5. SURV-003: published surveys past closes_at (become closed).
 *
 *   npx tsx scripts/dry-run/quiz-games-4.7.ts
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/dry-run/quiz-games-4.7.ts   (production, read-only)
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

  const hasCol = await sql`select 1 from information_schema.columns where table_name = 'quiz_attempt_questions' and column_name = 'points_possible'`;
  const nullFilter = hasCol.length ? sql`and aq.points_possible is null` : sql``;
  const [b] = await sql<{ rows: number; attempts: number }[]>`
    select count(*)::int as rows, count(distinct aq.attempt_id)::int as attempts
    from quiz_attempt_questions aq join quiz_attempts t on t.id = aq.attempt_id
    where t.status in ('submitted','expired') ${nullFilter}`;
  console.log(`1. QUIZ-005 snapshot backfill: ${b.rows} мөр (${b.attempts} оролдлого)`);
  const mism = await sql<{ org: string; quiz: string; name: string; max_score: number; snap: number }[]>`
    select o.name as org, q.title as quiz, u.last_name || ' ' || u.first_name as name, t.max_score,
      sum(case when aq.is_correct then aq.points_earned else qq.points end)::int as snap
    from quiz_attempts t
    join quiz_attempt_questions aq on aq.attempt_id = t.id
    join quiz_questions qq on qq.id = aq.question_id
    join quizzes q on q.id = t.quiz_id join organizations o on o.id = t.organization_id join users u on u.id = t.user_id
    where t.status in ('submitted','expired')
    group by o.name, q.title, u.last_name, u.first_name, t.id, t.max_score
    having sum(case when aq.is_correct then aq.points_earned else qq.points end) <> t.max_score
    order by o.name, q.title`;
  console.log(`   max_score-оос зөрөх (асуултын оноо хожим өөрчлөгдсөн): ${mism.length}`);
  for (const m of mism.slice(0, 20)) console.log(`   ${m.org} · "${m.quiz}" · ${m.name}: хадгалсан ${m.max_score}, snapshot ${m.snap}`);

  const lost = await sql<{ n: number }[]>`
    select count(*)::int as n from quiz_attempt_questions aq join quiz_attempts t on t.id = aq.attempt_id
    where t.status in ('submitted','expired') and aq.selected_answer_id is not null
      and not exists (select 1 from quiz_answers a where a.id = aq.selected_answer_id)`;
  console.log(`   Хуучин засвараар (DELETE+INSERT) алга болсон сонгосон хариулт: ${lost[0].n} мөр (review-д «сонгоогүй» харагдана)`);

  const rounded = await sql<{ org: string; quiz: string; name: string; score: number; max_score: number; percentage: number; pass_threshold: number }[]>`
    select o.name as org, q.title as quiz, u.last_name || ' ' || u.first_name as name, t.score, t.max_score, t.percentage, q.pass_threshold
    from quiz_attempts t join quizzes q on q.id = t.quiz_id join organizations o on o.id = t.organization_id join users u on u.id = t.user_id
    where t.passed and t.max_score > 0 and t.score * 100 < q.pass_threshold * t.max_score
    order by o.name, q.title`;
  console.log(`\n2. QUIZ-013 тойруулгаар тэнцсэн оролдлого (өөрчлөхгүй, мэдээлэл): ${rounded.length}`);
  for (const r of rounded) console.log(`   ${r.org} · "${r.quiz}" · ${r.name}: ${r.score}/${r.max_score} = ${r.percentage}% (босго ${r.pass_threshold}%)`);

  const comp = await sql<{ org: string; quiz: string; audience_type: string; targets: number; missing: number }[]>`
    select o.name as org, q.title as quiz, q.audience_type,
      (select count(*)::int from quiz_targets qt where qt.quiz_id = q.id) as targets,
      (select count(*)::int from users u where u.organization_id = q.organization_id and u.is_active
         and not exists (select 1 from quiz_targets qt where qt.quiz_id = q.id and qt.user_id = u.id)) as missing
    from quizzes q join organizations o on o.id = q.organization_id
    where q.mode = 'compliance' and q.status = 'published'
    order by o.name, q.title`;
  console.log(`\n3. QUIZ-008 нийтлэгдсэн заавал тест: ${comp.length}`);
  for (const c of comp) {
    console.log(`   ${c.org} · "${c.quiz}" (${c.audience_type}): target ${c.targets}, target-д ороогүй идэвхтэй ${c.missing}` +
      (c.audience_type === "all" ? " → динамик болно (шинэ ажилтан орно)" : " → snapshot хэвээр (түүхий сонголт хадгалагдаагүй)"));
  }

  const cw = await sql<{ org: string; title: string; n: number }[]>`
    select o.name as org, c.title, count(*)::int as n
    from crossword_attempts ca join crosswords c on c.id = ca.crossword_id join organizations o on o.id = c.organization_id
    where c.status = 'closed' and ca.status = 'in_progress'
    group by o.name, c.title order by o.name`;
  console.log(`\n4. CW-002 хаагдсан торонд гацсан in_progress: ${cw.reduce((s, r) => s + r.n, 0)}`);
  for (const r of cw) console.log(`   ${r.org} · "${r.title}": ${r.n} → 0 оноогоор дуусна`);

  const sv = await sql<{ org: string; title: string; closes_at: Date }[]>`
    select o.name as org, s.title, s.closes_at
    from surveys s join organizations o on o.id = s.organization_id
    where s.status = 'published' and s.closes_at is not null and s.closes_at < now()
    order by o.name`;
  console.log(`\n5. SURV-003 хугацаа өнгөрсөн нийтлэгдсэн судалгаа: ${sv.length}`);
  for (const s of sv) console.log(`   ${s.org} · "${s.title}" (хаагдах ${s.closes_at.toISOString()}) → closed`);
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
