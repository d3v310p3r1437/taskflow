/**
 * Phase 4.7 / QUIZ-005 / Q-14 — тестийн дүнг дахин тооцох тусдаа үйлдэл (regrade).
 *
 * Дүн илгээх үед snapshot хийгддэг тул асуултын оноо/зөв хариулт хожим өөрчлөгдсөн ч хуучин дүн
 * өөрчлөгдөхгүй. Алдаатай асуултыг засаад өмнөх оролдлогыг шинэ утгаар дахин тооцох шаардлагатай
 * бол энэ скриптийг ажиллуулна. Анхдагчаар DRY-RUN (юу ч өөрчлөхгүй, өмнө/дараах утгыг харуулна).
 *
 *   npx tsx scripts/quiz-regrade.ts --quiz <quizId>                 # dry-run
 *   npx tsx scripts/quiz-regrade.ts --quiz <quizId> --apply         # хэрэгжүүлэх (dev)
 *   ALLOW_PROD_READONLY=1 npx tsx scripts/quiz-regrade.ts --quiz <id>          # production dry-run
 *   ALLOW_PROD_WRITE=1 npx tsx scripts/quiz-regrade.ts --quiz <id> --apply     # production (backup-ын дараа)
 *
 * Зөвхөн submitted/expired оролдлогыг (practice-ээс бусад) тооцно. Тэнцсэн эсэх өөрчлөгдвөл
 * audit_logs-д мөр бичнэ.
 */
import "dotenv/config";
import postgres from "postgres";
import { scoreAttemptQuestions } from "../src/lib/quiz/attempt-scoring";

const args = process.argv.slice(2);
const quizId = args[args.indexOf("--quiz") + 1];
const apply = args.includes("--apply");
if (!quizId || args.indexOf("--quiz") < 0) {
  console.error("usage: --quiz <quizId> [--apply]");
  process.exit(1);
}

const url = new URL(process.env.DATABASE_URL!);
const isProd = (url.port || "5432") === "5432" || url.pathname === "/taskflow";
if (isProd && !(apply ? process.env.ALLOW_PROD_WRITE === "1" : process.env.ALLOW_PROD_READONLY === "1")) {
  console.error(apply
    ? "refusing: production DB write needs ALLOW_PROD_WRITE=1 (take a backup first)"
    : "refusing: production DB (dry-run with ALLOW_PROD_READONLY=1)");
  process.exit(1);
}
const sql = postgres(process.env.DATABASE_URL!, { max: 1 });

async function main() {
  const [quiz] = await sql<{ id: string; title: string; organization_id: string; pass_threshold: number; mode: string }[]>`
    select id, title, organization_id, pass_threshold, mode from quizzes where id = ${quizId}`;
  if (!quiz) throw new Error("quiz not found");
  if (quiz.mode === "practice" || quiz.mode === "live") throw new Error(`mode ${quiz.mode} is not regraded`);
  console.log(`DB: ${url.host}${url.pathname} · "${quiz.title}" · босго ${quiz.pass_threshold}% · ${apply ? "APPLY" : "DRY-RUN"}\n`);

  const attempts = await sql<{ id: string; user_id: string; name: string; score: number; max_score: number; percentage: number; passed: boolean }[]>`
    select t.id, t.user_id, u.last_name || ' ' || u.first_name as name, t.score, t.max_score, t.percentage, t.passed
    from quiz_attempts t join users u on u.id = t.user_id
    where t.quiz_id = ${quizId} and t.status in ('submitted','expired')
    order by u.last_name, t.attempt_number`;

  let changed = 0, passFlips = 0, roundingOnly = 0;
  await sql.begin(async (tx) => {
    for (const a of attempts) {
      const rows = await tx<{ id: string; question_id: string; selected_answer_id: string | null; points: number }[]>`
        select aq.id, aq.question_id, aq.selected_answer_id, q.points
        from quiz_attempt_questions aq join quiz_questions q on q.id = aq.question_id
        where aq.attempt_id = ${a.id}`;
      const correct = await tx<{ question_id: string; id: string }[]>`
        select question_id, id from quiz_answers
        where is_correct and question_id in ${tx(rows.length ? rows.map((r) => r.question_id) : ["00000000-0000-0000-0000-000000000000"])}`;
      const r = scoreAttemptQuestions(
        rows.map((x) => ({ id: x.id, questionId: x.question_id, selectedAnswerId: x.selected_answer_id, points: x.points })),
        new Map(correct.map((c) => [c.question_id, c.id])),
        quiz.pass_threshold,
      );
      const same = r.score === a.score && r.maxScore === a.max_score && r.percentage === a.percentage && r.passed === a.passed;
      if (same) continue;
      changed++;
      if (r.passed !== a.passed) passFlips++;
      // Асуулт өөрчлөгдөөгүй ч 4.7-оос өмнөх тойруулгаар (79.5% → 80%) тэнцсэн оролдлого шинэ дүрмээр
      // тэнцэхгүй болно — шийдвэр 3 (хуучныг өөрчлөхгүй)-тай зөрчилдөх тул тусад нь сануулна.
      const roundingFlip = r.score === a.score && r.maxScore === a.max_score && r.passed !== a.passed;
      if (roundingFlip) roundingOnly++;
      console.log((roundingFlip ? "  ⚠ (зөвхөн тойруулгын дүрэм)" : "") +`  ${a.name}: ${a.score}/${a.max_score} (${a.percentage}%, ${a.passed ? "тэнцсэн" : "тэнцээгүй"}) → ` +
        `${r.score}/${r.maxScore} (${r.percentage}%, ${r.passed ? "тэнцсэн" : "тэнцээгүй"})`);
      if (!apply) continue;
      for (const u of r.updates) {
        await tx`update quiz_attempt_questions set is_correct = ${u.isCorrect}, points_earned = ${u.pointsEarned},
          points_possible = ${u.pointsPossible}, correct_answer_id = ${u.correctAnswerId} where id = ${u.id}`;
      }
      await tx`update quiz_attempts set score = ${r.score}, max_score = ${r.maxScore}, percentage = ${r.percentage}, passed = ${r.passed}
        where id = ${a.id}`;
      await tx`insert into audit_logs (organization_id, actor_name, action, target_type, target_id, target_label, summary)
        values (${quiz.organization_id}, 'scripts/quiz-regrade', 'quiz_attempt.regraded', 'quiz_attempt', ${a.id}, ${quiz.title},
          ${`Дүн дахин тооцогдов (regrade): ${a.score}/${a.max_score} → ${r.score}/${r.maxScore}`})`;
    }
  });
  if (roundingOnly > 0) {
    console.log(`\n⚠ ${roundingOnly} оролдлогын тэнцэлт асуулт өөрчлөгдөөгүй ч зөвхөн тойруулгын шинэ дүрмээс болж солигдоно — --apply хийхээс өмнө шийдвэрлэнэ үү.`);
  }
  console.log(`\nНийт ${attempts.length} оролдлого, өөрчлөгдөх ${changed}, тэнцэлт солигдох ${passFlips}.` +
    (apply ? " Хэрэгжүүлэв." : " (dry-run — юу ч өөрчлөгдөөгүй)"));
}

main()
  .catch((e) => { console.error(e); process.exitCode = 1; })
  .finally(() => sql.end());
