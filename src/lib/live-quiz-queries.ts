// Shared DB query helpers for live quiz — used by both server actions and SSE route.
// No "use server" — just pure DB reads.

import { db } from "@/db";
import { eq, and, asc, desc, inArray, sql } from "drizzle-orm";
import {
  liveSessions, liveSessionQuestions, liveParticipants, liveAnswers,
  quizQuestions, quizAnswers, quizzes, quizCategories,
} from "@/db/schema/quiz";
import { users } from "@/db/schema/users";

export type LeaderboardEntry = {
  rank: number;
  userId: string;
  name: string;
  avatarUrl: string | null;
  totalScore: number;
  correctCount: number;   // энэ сесст зөв хариулсан тоо
  wrongCount: number;     // хариулсан ч буруу байсан тоо (хариулаагүй нь орохгүй)
  unansweredCount: number; // хариулаагүй асуултын тоо (нийт − зөв − буруу)
};

export type QuestionForClient = {
  questionId: string;
  text: string;
  imageUrl: string | null;
  difficulty: string;
  categoryName: string;
  explanation: string | null;
  answers: { id: string; text: string; imageUrl: string | null; sortOrder: number }[];
};

export type LiveStatePayload = {
  sessionId: string;
  quizTitle: string;
  status: string;
  currentQuestionIndex: number;
  totalQuestions: number;
  isHost: boolean;
  participants: { userId: string; name: string; totalScore: number }[];
  // status === "active"
  activeQuestion?: {
    questionId: string;
    text: string;
    imageUrl: string | null;
    difficulty: string;
    categoryName: string;
    explanation: string | null;
    answers: { id: string; text: string; imageUrl: string | null; sortOrder: number }[];
    durationSeconds: number;
    remainingMs: number;
    myAnswerId: string | null;
  };
  // status === "question_result"
  questionResult?: {
    correctAnswerId: string | null;
    leaderboard: LeaderboardEntry[];
    myAnswerId: string | null;
    myScore: number;
    remainingMs: number;
    scores: Record<string, number>;   // userId → тухайн асуултаас авсан оноо
    explanation: string | null;       // QUIZ-004: зөвхөн дүнгийн үед илгээнэ
  };
  // status === "finished"
  finalLeaderboard?: LeaderboardEntry[];
};

// Lobby-д харуулах тэмцээний тогтмол мэдээлэл. Session question snapshot нь үүсгэсний
// дараа өөрчлөгддөггүй тул page.tsx-д НЭГ УДАА татаж prop болгон дамжуулна (watchdog-д давтахгүй).
export type LobbyInfo = {
  questionCount:    number;
  totalTimeSeconds: number;   // Σ асуулт бүрийн хугацаа
  minDuration:      number;
  maxDuration:      number;
  categories:       string[]; // ялгаатай ангиллын нэрс
  difficultyCounts: { easy: number; medium: number; hard: number };
  participantLimit: number | null;
  scheduledStartAt: string | null;   // ISO — lobby countdown ЗӨВХӨН харуулах (сервер эхлүүлнэ)
};

export async function getLobbyInfo(sessionId: string, orgId: string): Promise<LobbyInfo> {
  const [limitRow, rows] = await Promise.all([
    db
      .select({
        participantLimit: liveSessions.participantLimit,
        scheduledStartAt: liveSessions.scheduledStartAt,
      })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1),
    db
      .select({
        durationSeconds: liveSessionQuestions.durationSeconds,
        difficulty:      quizQuestions.difficulty,
        categoryName:    quizCategories.name,
      })
      .from(liveSessionQuestions)
      .innerJoin(quizQuestions, eq(liveSessionQuestions.questionId, quizQuestions.id))
      .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
      .where(and(
        eq(liveSessionQuestions.sessionId, sessionId),
        eq(liveSessionQuestions.organizationId, orgId),
      )),
  ]);

  const durations = rows.map((r) => r.durationSeconds);
  const categories = [...new Set(rows.map((r) => r.categoryName))];
  const difficultyCounts = { easy: 0, medium: 0, hard: 0 };
  for (const r of rows) {
    if (r.difficulty === "easy" || r.difficulty === "medium" || r.difficulty === "hard") {
      difficultyCounts[r.difficulty] += 1;
    }
  }

  return {
    questionCount:    rows.length,
    totalTimeSeconds: durations.reduce((s, d) => s + d, 0),
    minDuration:      durations.length ? Math.min(...durations) : 0,
    maxDuration:      durations.length ? Math.max(...durations) : 0,
    categories,
    difficultyCounts,
    participantLimit: limitRow[0]?.participantLimit ?? null,
    scheduledStartAt: limitRow[0]?.scheduledStartAt?.toISOString() ?? null,
  };
}

/** status="active" сессийн явагдаж буй асуултын id (бусад төлөвт undefined). */
export async function getActiveQuestionId(sessionId: string): Promise<string | undefined> {
  const [s] = await db
    .select({ status: liveSessions.status, idx: liveSessions.currentQuestionIndex })
    .from(liveSessions)
    .where(eq(liveSessions.id, sessionId))
    .limit(1);
  if (s?.status !== "active") return undefined;
  const [cur] = await db
    .select({ questionId: liveSessionQuestions.questionId })
    .from(liveSessionQuestions)
    .where(eq(liveSessionQuestions.sessionId, sessionId))
    .orderBy(asc(liveSessionQuestions.sortOrder))
    .offset(s.idx)
    .limit(1);
  return cur?.questionId;
}

/**
 * @param hideQuestionId явагдаж буй асуулт — түүний оноо/зөв-буруу тоог хасна, эс бол refresh хийхэд
 *   өөрийн оноо өссөнөөр хариулт зөв эсэх асуулт дуусахаас өмнө ил гарна (3.5-аас шилжсэн дүрэм).
 */
export async function getLeaderboard(sessionId: string, limit: number, hideQuestionId?: string): Promise<LeaderboardEntry[]> {
  const counted = hideQuestionId ? sql`${liveAnswers.questionId} <> ${hideQuestionId}` : sql`true`;
  const hiddenScore = hideQuestionId
    ? sql<number>`coalesce(sum(${liveAnswers.score}) filter (where ${liveAnswers.questionId} = ${hideQuestionId}), 0)`
    : sql<number>`0`;
  const visibleScore = sql<number>`cast(${liveParticipants.totalScore} - ${hiddenScore} as integer)`;
  // Хариулаагүй = нийт асуулт − (зөв + буруу). Сессийн нийт асуултын тоог 1 query-ээр
  // (N+1-гүй) авч мөр бүрд ижлээр хэрэглэнэ.
  const [rows, totalRows] = await Promise.all([
    db
      .select({
        userId:       liveParticipants.userId,
        totalScore:   visibleScore,
        firstName:    users.firstName,
        lastName:     users.lastName,
        avatarUrl:    users.avatarUrl,
        correctCount: sql<number>`cast(count(*) filter (where ${liveAnswers.isCorrect} = true and ${counted}) as integer)`,
        wrongCount:   sql<number>`cast(count(*) filter (where ${liveAnswers.isCorrect} = false and ${counted}) as integer)`,
      })
      .from(liveParticipants)
      .innerJoin(users, eq(liveParticipants.userId, users.id))
      .leftJoin(liveAnswers, eq(liveAnswers.participantId, liveParticipants.id))
      .where(eq(liveParticipants.sessionId, sessionId))
      .groupBy(liveParticipants.id, liveParticipants.userId, liveParticipants.totalScore, users.firstName, users.lastName, users.avatarUrl)
      .orderBy(desc(visibleScore))
      .limit(limit),
    db
      .select({ cnt: sql<number>`cast(count(*) as integer)` })
      .from(liveSessionQuestions)
      .where(eq(liveSessionQuestions.sessionId, sessionId)),
  ]);

  const total = totalRows[0]?.cnt ?? 0;

  return rows.map((r, i) => ({
    rank:            i + 1,
    userId:          r.userId,
    name:            `${r.lastName ?? ""} ${r.firstName ?? ""}`.trim() || "Нэргүй",
    avatarUrl:       r.avatarUrl,
    totalScore:      r.totalScore,
    correctCount:    r.correctCount,
    wrongCount:      r.wrongCount,
    unansweredCount: Math.max(0, total - r.correctCount - r.wrongCount),
  }));
}

export async function getQuestionForClient(questionId: string): Promise<QuestionForClient | null> {
  const [q] = await db
    .select({
      id:           quizQuestions.id,
      text:         quizQuestions.text,
      imageUrl:     quizQuestions.imageUrl,
      difficulty:   quizQuestions.difficulty,
      categoryName: quizCategories.name,
    })
    .from(quizQuestions)
    .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
    .where(eq(quizQuestions.id, questionId))
    .limit(1);
  if (!q) return null;

  const answers = await db
    .select({ id: quizAnswers.id, text: quizAnswers.text, imageUrl: quizAnswers.imageUrl, sortOrder: quizAnswers.sortOrder })
    .from(quizAnswers)
    .where(eq(quizAnswers.questionId, questionId))
    .orderBy(asc(quizAnswers.sortOrder));

  return {
    questionId:   q.id,
    text:         q.text,
    imageUrl:     q.imageUrl,
    difficulty:   q.difficulty,
    categoryName: q.categoryName,
    // QUIZ-004: the explanation usually gives the answer away — never sent while the question
    // is open; it arrives with the result (getQuestionExplanation).
    explanation:  null,
    answers,
  };
}

/** Тайлбар — зөвхөн question_result үед клиент рүү илгээнэ (QUIZ-004). */
export async function getQuestionExplanation(questionId: string): Promise<string | null> {
  const [q] = await db
    .select({ explanation: quizQuestions.explanation })
    .from(quizQuestions)
    .where(eq(quizQuestions.id, questionId))
    .limit(1);
  return q?.explanation ?? null;
}

export async function getLiveSessionStatePayload(
  sessionId: string,
  userId: string,
  hostUserId: string,
): Promise<LiveStatePayload | null> {
  const RESULT_PAUSE_SECONDS = 5;

  const [session] = await db
    .select({
      id:                   liveSessions.id,
      quizId:               liveSessions.quizId,
      status:               liveSessions.status,
      currentQuestionIndex: liveSessions.currentQuestionIndex,
      questionStartedAt:    liveSessions.questionStartedAt,
      createdBy:            liveSessions.createdBy,
    })
    .from(liveSessions)
    .where(eq(liveSessions.id, sessionId))
    .limit(1);

  if (!session) return null;

  const [quiz] = await db
    .select({ title: quizzes.title })
    .from(quizzes)
    .where(eq(quizzes.id, session.quizId))
    .limit(1);

  const sqRows = await db
    .select({ id: liveSessionQuestions.id })
    .from(liveSessionQuestions)
    .where(eq(liveSessionQuestions.sessionId, sessionId));
  const total = sqRows.length;

  // Явагдаж буй асуултын оноог leaderboard-оос хасна (хариулт эрт ил гарахгүй).
  const activeQuestionId = await getActiveQuestionId(sessionId);
  const participants = await getLeaderboard(sessionId, 100, activeQuestionId);
  const now = new Date();
  const isHost = session.createdBy === hostUserId;

  const base: LiveStatePayload = {
    sessionId,
    quizTitle:            quiz?.title ?? "",
    status:               session.status,
    currentQuestionIndex: session.currentQuestionIndex,
    totalQuestions:       total,
    isHost,
    participants,
  };

  if (session.status === "active" && session.questionStartedAt) {
    const [sessionQ] = await db
      .select({
        questionId:      liveSessionQuestions.questionId,
        durationSeconds: liveSessionQuestions.durationSeconds,
      })
      .from(liveSessionQuestions)
      .where(eq(liveSessionQuestions.sessionId, sessionId))
      .orderBy(asc(liveSessionQuestions.sortOrder))
      .offset(session.currentQuestionIndex)
      .limit(1);

    if (sessionQ) {
      const question = await getQuestionForClient(sessionQ.questionId);
      const elapsed = now.getTime() - session.questionStartedAt.getTime();
      const remainingMs = Math.max(0, sessionQ.durationSeconds * 1000 - elapsed);

      // Check if user already answered
      const [participant] = await db
        .select({ id: liveParticipants.id })
        .from(liveParticipants)
        .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)))
        .limit(1);

      let myAnswerId: string | null = null;
      if (participant) {
        const [myAnswer] = await db
          .select({ selectedAnswerId: liveAnswers.selectedAnswerId })
          .from(liveAnswers)
          .where(and(
            eq(liveAnswers.sessionId, sessionId),
            eq(liveAnswers.participantId, participant.id),
            eq(liveAnswers.questionId, sessionQ.questionId),
          ))
          .limit(1);
        myAnswerId = myAnswer?.selectedAnswerId ?? null;
      }

      base.activeQuestion = question ? {
        ...question,
        durationSeconds: sessionQ.durationSeconds,
        remainingMs,
        myAnswerId,
      } : undefined;
    }
  }

  if (session.status === "question_result" && session.questionStartedAt) {
    const [sessionQ] = await db
      .select({ questionId: liveSessionQuestions.questionId })
      .from(liveSessionQuestions)
      .where(eq(liveSessionQuestions.sessionId, sessionId))
      .orderBy(asc(liveSessionQuestions.sortOrder))
      .offset(session.currentQuestionIndex)
      .limit(1);

    const [correctAnswer] = sessionQ
      ? await db
          .select({ id: quizAnswers.id })
          .from(quizAnswers)
          .where(and(eq(quizAnswers.questionId, sessionQ.questionId), eq(quizAnswers.isCorrect, true)))
          .limit(1)
      : [];

    const leaderboard = await getLeaderboard(sessionId, 10);
    const elapsed = now.getTime() - session.questionStartedAt.getTime();
    const remainingMs = Math.max(0, RESULT_PAUSE_SECONDS * 1000 - elapsed);

    // Тухайн асуултаас оролцогч бүрийн авсан оноо (reconnect/watchdog замд leaderboard badge-д)
    const scoreRows = sessionQ
      ? await db
          .select({ userId: liveParticipants.userId, score: liveAnswers.score })
          .from(liveAnswers)
          .innerJoin(liveParticipants, eq(liveAnswers.participantId, liveParticipants.id))
          .where(and(eq(liveAnswers.sessionId, sessionId), eq(liveAnswers.questionId, sessionQ.questionId)))
      : [];
    const scores: Record<string, number> = {};
    for (const r of scoreRows) scores[r.userId] = r.score;

    const [participant] = await db
      .select({ id: liveParticipants.id })
      .from(liveParticipants)
      .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)))
      .limit(1);

    let myAnswerId: string | null = null;
    let myScore = 0;
    if (participant && sessionQ) {
      const [myAnswer] = await db
        .select({ selectedAnswerId: liveAnswers.selectedAnswerId, score: liveAnswers.score })
        .from(liveAnswers)
        .where(and(
          eq(liveAnswers.sessionId, sessionId),
          eq(liveAnswers.participantId, participant.id),
          eq(liveAnswers.questionId, sessionQ.questionId),
        ))
        .limit(1);
      myAnswerId = myAnswer?.selectedAnswerId ?? null;
      myScore = myAnswer?.score ?? 0;
    }

    base.questionResult = {
      correctAnswerId: correctAnswer?.id ?? null,
      leaderboard,
      myAnswerId,
      myScore,
      remainingMs,
      scores,
      explanation: sessionQ ? await getQuestionExplanation(sessionQ.questionId) : null,
    };
  }

  if (session.status === "finished") {
    base.finalLeaderboard = await getLeaderboard(sessionId, 50);
  }

  return base;
}

// Used by tick to resolve questions with offset
export async function getSessionQuestion(sessionId: string, index: number) {
  const [row] = await db
    .select({
      questionId:      liveSessionQuestions.questionId,
      durationSeconds: liveSessionQuestions.durationSeconds,
    })
    .from(liveSessionQuestions)
    .where(eq(liveSessionQuestions.sessionId, sessionId))
    .orderBy(asc(liveSessionQuestions.sortOrder))
    .offset(index)
    .limit(1);
  return row ?? null;
}

export async function countSessionQuestions(sessionId: string): Promise<number> {
  const rows = await db
    .select({ id: liveSessionQuestions.id })
    .from(liveSessionQuestions)
    .where(eq(liveSessionQuestions.sessionId, sessionId));
  return rows.length;
}
