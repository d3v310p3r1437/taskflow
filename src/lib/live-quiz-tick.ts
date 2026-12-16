// Global singleton tick for live quiz session progression (1 sec interval).
// Lazy: starts when first active session is created, stops when none remain.
// Safe: each session processed in try/catch so one failure won't affect others.
// RLS stage 3 (RM-07 batch 2): the tick runs outside any request and serves every organization.
// Cross-org scans (which sessions to process) use the owner pool `dbSystem`; each session is then
// processed inside `asOrg(session.organizationId, …)` so the routed `db` (and live-quiz-queries)
// sees that organization's rows. Never rely on the context inherited from the request that started
// the interval — it belongs to one org only.

import { db, dbSystem } from "@/db";
import { asOrg } from "@/db/org-routing";
import { eq, and, lte, inArray, asc, desc } from "drizzle-orm";
import {
  liveSessions, liveSessionQuestions, liveParticipants, liveAnswers,
  quizQuestions, quizAnswers,
} from "@/db/schema/quiz";
import { users } from "@/db/schema/users";
import { liveQuizEmitter } from "./live-quiz-emitter";
import { getOrgModulesSystem } from "./modules/state-system";
import type { ModuleKey } from "./modules/registry";
import {
  getLeaderboard, getQuestionForClient, getSessionQuestion, countSessionQuestions, getQuestionExplanation,
} from "./live-quiz-queries";

const RESULT_PAUSE_MS = 5_000;

const g = global as typeof global & {
  _liveQuizTick?: ReturnType<typeof setInterval> | null;
  _liveQuizTickStartedAt?: number | null;   // in-flight tick эхэлсэн ms; null = чөлөөтэй
};

const TICK_STALE_MS = 5_000;   // энэ хугацаанаас удаан "ажиллаж байгаа" tick-ийг гацсан гэж үзнэ

// ── Entry point ────────────────────────────────────────────────

export function ensureLiveQuizTickRunning() {
  if (g._liveQuizTick) return;
  console.log("[live-quiz-tick] starting");
  g._liveQuizTickStartedAt = null;   // шинэ interval — өмнөх гацсан төлөвийг цэвэрлэнэ
  g._liveQuizTick = setInterval(() => {
    // Reentrancy guard: өмнөх tick дуусаагүй бол алгасна (давхцсан tick нэг шилжилтийг
    // хоёр удаа боловсруулж ДАВХАР emit хийхээс сэргийлнэ). ГЭХДЭЭ 5 сек-ээс удвал өмнөх
    // tick гацсан/үхсэн гэж үзэж дахин ажиллуулна — tick мөнхөд үхэхээс сэргийлнэ.
    const started = g._liveQuizTickStartedAt;
    if (started != null && Date.now() - started < TICK_STALE_MS) return;
    g._liveQuizTickStartedAt = Date.now();
    void runTick()
      .catch((err) => console.error("[live-quiz-tick] fatal:", err))
      .finally(() => { g._liveQuizTickStartedAt = null; });
  }, 1_000);
}

function stopTick() {
  if (g._liveQuizTick) {
    clearInterval(g._liveQuizTick);
    g._liveQuizTick = null;
    console.log("[live-quiz-tick] stopped — no active sessions");
  }
}

// ── Main tick ──────────────────────────────────────────────────

async function runTick() {
  const now = new Date();

  // Auto-start scheduled sessions
  await checkScheduledStarts(now);

  // Process active/question_result sessions
  const sessions = await dbSystem
    .select({
      id:                   liveSessions.id,
      organizationId:       liveSessions.organizationId,
      status:               liveSessions.status,
      currentQuestionIndex: liveSessions.currentQuestionIndex,
      questionStartedAt:    liveSessions.questionStartedAt,
    })
    .from(liveSessions)
    .where(inArray(liveSessions.status, ["active", "question_result"]));

  for (const session of sessions) {
    try {
      await asOrg(session.organizationId, () =>
        session.status === "active" ? processActive(session, now) : processQuestionResult(session, now),
      );
    } catch (err) {
      console.error(`[live-quiz-tick] session ${session.id}:`, err);
    }
  }

  // Auto-stop when nothing left to watch
  const watchable = await dbSystem
    .select({ id: liveSessions.id })
    .from(liveSessions)
    .where(inArray(liveSessions.status, ["lobby", "active", "question_result"]))
    .limit(1);

  if (watchable.length === 0) stopTick();
}

// ── Scheduled auto-start ───────────────────────────────────────

async function checkScheduledStarts(now: Date) {
  // Session-level scheduled_start_at ганц эх сурвалж (лобби тус бүр өөрийн цагтай). QuizForm
  // нь quiz-ийн liveScheduledAt-ыг session үүсгэхэд энэ талбар руу дамжуулдаг тул scheduling
  // санаа бүхэлдээ session дээр төвлөрнө. Ингэснээр тухайн session-д host "гараар" сонгосныг
  // (scheduledStartAt=NULL) quiz-level хуучин утга дарж, санамсаргүй автомат эхлэлт хийхээс сэргийлнэ.
  // Цаг хүрвэл СЕРВЕР талаас эхлүүлнэ — клиент countdown зөвхөн харуулах зорилготой.
  const scheduled = await dbSystem
    .select({ id: liveSessions.id, organizationId: liveSessions.organizationId })
    .from(liveSessions)
    .where(and(
      eq(liveSessions.status, "lobby"),
      lte(liveSessions.scheduledStartAt, now),
    ));

  // RM-23: quiz модуль унтраалттай байгууллагын хуваарьт эхлэлт хөлдөнө (lobby хэвээр үлдэж,
  // модулийг дахин асаахад дараагийн tick гүйцээж эхлүүлнэ).
  for (const s of await scheduledStartsForEnabledOrgs(scheduled, getOrgModulesSystem)) {
    try {
      await asOrg(s.organizationId, () => doStartSession(s.id, now));
    } catch (err) {
      console.error(`[live-quiz-tick] auto-start ${s.id}:`, err);
    }
  }
}

/** RM-23: keeps only sessions whose organization has the quiz module on (one read per org). */
export async function scheduledStartsForEnabledOrgs<T extends { organizationId: string }>(
  rows: readonly T[],
  readModules: (orgId: string) => Promise<ReadonlySet<ModuleKey>>,
): Promise<T[]> {
  const quizOn = new Map<string, boolean>();
  for (const orgId of new Set(rows.map((r) => r.organizationId))) {
    quizOn.set(orgId, (await readModules(orgId)).has("quiz"));
  }
  return rows.filter((r) => quizOn.get(r.organizationId));
}

// ── Process active session ─────────────────────────────────────

async function processActive(
  session: { id: string; currentQuestionIndex: number; questionStartedAt: Date | null },
  now: Date,
) {
  if (!session.questionStartedAt) return;

  const currentQ = await getSessionQuestion(session.id, session.currentQuestionIndex);
  if (!currentQ) return;

  const elapsed = now.getTime() - session.questionStartedAt.getTime();
  if (elapsed < currentQ.durationSeconds * 1000) return;

  // Time's up — move to question_result
  const [correctAnswer] = await db
    .select({ id: quizAnswers.id })
    .from(quizAnswers)
    .where(and(
      eq(quizAnswers.questionId, currentQ.questionId),
      eq(quizAnswers.isCorrect, true),
    ))
    .limit(1);

  const leaderboard = await getLeaderboard(session.id, 10);

  // Per-participant score for THIS question — client reads its own to show "+N оноо"
  const answerRows = await db
    .select({ userId: liveParticipants.userId, score: liveAnswers.score })
    .from(liveAnswers)
    .innerJoin(liveParticipants, eq(liveAnswers.participantId, liveParticipants.id))
    .where(and(
      eq(liveAnswers.sessionId, session.id),
      eq(liveAnswers.questionId, currentQ.questionId),
    ));
  const scores: Record<string, number> = {};
  for (const r of answerRows) scores[r.userId] = r.score;

  await db
    .update(liveSessions)
    .set({ status: "question_result", questionStartedAt: now, updatedAt: now })
    .where(and(eq(liveSessions.id, session.id), eq(liveSessions.status, "active")));

  liveQuizEmitter.emitToSession(session.id, {
    type:            "question_result",
    questionIndex:   session.currentQuestionIndex,
    correctAnswerId: correctAnswer?.id ?? null,
    leaderboard,
    scores,
    explanation:     await getQuestionExplanation(currentQ.questionId), // QUIZ-004: only with the result
  });
}

// ── Process question_result pause ──────────────────────────────

async function processQuestionResult(
  session: { id: string; currentQuestionIndex: number; questionStartedAt: Date | null },
  now: Date,
) {
  if (!session.questionStartedAt) return;

  const elapsed = now.getTime() - session.questionStartedAt.getTime();
  if (elapsed < RESULT_PAUSE_MS) return;

  const total = await countSessionQuestions(session.id);
  const nextIndex = session.currentQuestionIndex + 1;

  if (nextIndex >= total) {
    // Session finished
    await db
      .update(liveSessions)
      .set({ status: "finished", finishedAt: now, updatedAt: now })
      .where(and(eq(liveSessions.id, session.id), eq(liveSessions.status, "question_result")));

    const finalLeaderboard = await getLeaderboard(session.id, 50);
    liveQuizEmitter.emitToSession(session.id, {
      type:             "session_finished",
      finalLeaderboard,
    });
  } else {
    // Advance to next question
    const nextQ = await getSessionQuestion(session.id, nextIndex);
    if (!nextQ) return;

    const question = await getQuestionForClient(nextQ.questionId);

    await db
      .update(liveSessions)
      .set({
        status:               "active",
        currentQuestionIndex: nextIndex,
        questionStartedAt:    now,
        updatedAt:            now,
      })
      .where(and(eq(liveSessions.id, session.id), eq(liveSessions.status, "question_result")));

    liveQuizEmitter.emitToSession(session.id, {
      type:            "question_started",
      questionIndex:   nextIndex,
      question,
      durationSeconds: nextQ.durationSeconds,
    });
  }
}

// ── Start session (used by manual start + auto-start) ──────────

export async function doStartSession(sessionId: string, now: Date) {
  const firstQ = await getSessionQuestion(sessionId, 0);
  if (!firstQ) throw new Error("No questions in session");

  const question = await getQuestionForClient(firstQ.questionId);

  await db
    .update(liveSessions)
    .set({
      status:            "active",
      startedAt:         now,
      questionStartedAt: now,
      updatedAt:         now,
    })
    .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.status, "lobby")));

  liveQuizEmitter.emitToSession(sessionId, {
    type:            "question_started",
    questionIndex:   0,
    question,
    durationSeconds: firstQ.durationSeconds,
  });
}
