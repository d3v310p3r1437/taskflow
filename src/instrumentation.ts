// QUIZ-012: сервер (контейнер) дахин асахад live тэмцээний in-memory tick устдаг тул идэвхтэй,
// лобби эсвэл товлосон сесс DB-д байвал эхлэх үед нь tick-ийг сэргээнэ. SSE route холбогдох
// бүрт мөн idempotent дууддаг (давхар хамгаалалт). Алдаа гарвал серверийн эхлэлтийг унагахгүй.
export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  if (process.env.NEXT_PHASE === "phase-production-build") return;
  try {
    // dbSystem: start-up scan across every organization (no request, no org context) — RM-07 batch 2.
    const [{ dbSystem }, { inArray }, { liveSessions }, { ensureLiveQuizTickRunning }] = await Promise.all([
      import("@/db"),
      import("drizzle-orm"),
      import("@/db/schema/quiz"),
      import("@/lib/live-quiz-tick"),
    ]);
    const [row] = await dbSystem
      .select({ id: liveSessions.id })
      .from(liveSessions)
      .where(inArray(liveSessions.status, ["lobby", "active", "question_result"]))
      .limit(1);
    if (row) ensureLiveQuizTickRunning();
  } catch (err) {
    console.error("[instrumentation] live quiz tick recovery skipped:", err);
  }
}
