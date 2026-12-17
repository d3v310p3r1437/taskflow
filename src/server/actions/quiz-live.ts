"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, asc, desc, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  quizzes, quizTargets, liveSessions, liveSessionQuestions,
  liveParticipants, liveAnswers, quizAnswers, quizQuestions, quizCategories,
} from "@/db/schema/quiz";
import { users } from "@/db/schema/users";
import { requireSession, getSessionOrgId, requirePermission, allowWhileGated } from "@/lib/rbac";
import { zodFieldErrors, actionErrorMessage, logActionError, type ActionResult } from "./types";
import { createLiveSessionSchema, type CreateLiveSessionInput, type LiveSessionQuestionRowInput } from "@/lib/validators/quiz";
import { ensureLiveQuizTickRunning, doStartSession } from "@/lib/live-quiz-tick";
import { liveQuizEmitter } from "@/lib/live-quiz-emitter";
import { getLeaderboard, getActiveQuestionId, getLiveSessionStatePayload, type LiveStatePayload } from "@/lib/live-quiz-queries";
import { getQuizAudienceUserIds, isQuizAudienceMember } from "@/lib/quiz/audience";
import { notify } from "@/lib/notify";
import { writeAuditLog } from "@/lib/audit";
import { requireModule } from "@/lib/modules/state";

// ── Public types ───────────────────────────────────────────────

export type MyLiveSessionItem = {
  quizId:           string;
  quizTitle:        string;
  quizDescription:  string | null;
  // Latest session for this quiz (any status), or null if none created yet
  sessionId:        string | null;
  sessionStatus:    "lobby" | "active" | "question_result" | "finished" | null;
  liveStartType:    "manual" | "scheduled";
  liveScheduledAt:  Date | null;
  questionCount:    number;   // from the latest session's question snapshot
  participantCount: number;   // participants in the latest session
  joined:           boolean;  // did I join the latest session
  totalScore:       number;   // my score in the latest session
  myRank:           number | null;  // my placement in the latest session (joined ? rank : null)
  sessionDate:      Date | null;    // latest session's createdAt — огнооны шүүлтэд
};

export type LiveQuizListItem = {
  sessionId:     string;
  status:        string;
  participantCount: number;
  totalQuestions: number;
  createdAt:     Date;
};

// ── createLiveSession ──────────────────────────────────────────

export async function createLiveSession(
  input: CreateLiveSessionInput,
): Promise<ActionResult<{ sessionId: string }>> {
  try {
    await requirePermission("quiz:manage");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = createLiveSessionSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: "Мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const { quizId } = parsed.data;

    // Verify quiz belongs to org + is live + published
    const [quiz] = await db
      .select({ id: quizzes.id, title: quizzes.title, mode: quizzes.mode, status: quizzes.status, audienceType: quizzes.audienceType })
      .from(quizzes)
      .where(and(eq(quizzes.id, quizId), eq(quizzes.organizationId, orgId)))
      .limit(1);

    if (!quiz)                       return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.mode !== "live")        return { ok: false, error: "Зөвхөн уралдааны горимтой тестэд сесс үүсгэнэ." };
    if (quiz.status !== "published") return { ok: false, error: "Тест нийтлэгдсэн байх ёстой." };

    // Тогтоосон эхлэх цаг — ирээдүйд байх ёстой (өнгөрсөн цаг тавьвал шууд эхэлнэ).
    let scheduledStartAt: Date | null = null;
    if (parsed.data.scheduledStartAt) {
      const dt = new Date(parsed.data.scheduledStartAt);
      if (Number.isNaN(dt.getTime())) {
        return { ok: false, error: "Эхлэх цаг буруу байна." };
      }
      if (dt.getTime() <= Date.now()) {
        return { ok: false, error: "Тогтоосон эхлэх цаг ирээдүйд байх ёстой." };
      }
      scheduledStartAt = dt;
    }

    // Check for already active/lobby session (fast path; re-checked under a lock below — QUIZ-012)
    const [existingSession] = await db
      .select({ id: liveSessions.id, status: liveSessions.status })
      .from(liveSessions)
      .where(and(
        eq(liveSessions.quizId, quizId),
        inArray(liveSessions.status, ["lobby", "active", "question_result"]),
      ))
      .limit(1);
    if (existingSession) return { ok: false, error: "Энэ тестийн идэвхтэй сесс аль хэдийн байна." };

    // Resolve questions to insert into live_session_questions
    let resolvedQuestions: { questionId: string; sortOrder: number; durationSeconds: number }[];

    if (parsed.data.selectionMode === "random") {
      // Server-side random selection — client never sees which questions are picked
      const { categoryIds, difficulties, count, durationSeconds } = parsed.data;
      const conditions = [
        eq(quizQuestions.organizationId, orgId),
        eq(quizQuestions.isActive, true),
        inArray(quizQuestions.difficulty, difficulties),
        ...(categoryIds.length > 0 ? [inArray(quizQuestions.categoryId, categoryIds)] : []),
      ] as const;

      const picked = await db
        .select({ id: quizQuestions.id })
        .from(quizQuestions)
        .where(and(...conditions))
        .orderBy(sql`RANDOM()`)
        .limit(count);

      if (picked.length < count) {
        return { ok: false, error: `Шалгуурт тохирох идэвхтэй асуулт хангалтгүй (${picked.length} байна, ${count} шаардлагатай).` };
      }
      resolvedQuestions = picked.map((q, i) => ({
        questionId:      q.id,
        sortOrder:       i,
        durationSeconds,
      }));
    } else {
      // Manual: validate all question IDs belong to this org (defense-in-depth)
      const { questions } = parsed.data;
      const questionIds   = questions.map((q) => q.questionId);
      const validQs       = await db
        .select({ id: quizQuestions.id })
        .from(quizQuestions)
        .where(and(inArray(quizQuestions.id, questionIds), eq(quizQuestions.organizationId, orgId)));
      if (validQs.length !== new Set(questionIds).size) {
        return { ok: false, error: "Зарим асуулт энэ байгууллагад хамаарахгүй байна." };
      }
      resolvedQuestions = questions;
    }

    const sessionId = await db.transaction(async (tx) => {
      // QUIZ-012: нэг тестэд зэрэг хоёр сесс үүсэхээс сэргийлж quizId-аар serialize хийнэ.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${"live-session:" + quizId})::bigint)`);
      const [dup] = await tx
        .select({ id: liveSessions.id })
        .from(liveSessions)
        .where(and(eq(liveSessions.quizId, quizId), inArray(liveSessions.status, ["lobby", "active", "question_result"])))
        .limit(1);
      if (dup) return null;

      const [newSession] = await tx
        .insert(liveSessions)
        .values({
          quizId,
          organizationId:   orgId,
          status:           "lobby",
          participantLimit: parsed.data.participantLimit,
          hostPlays:        parsed.data.hostPlays,
          scheduledStartAt,
          createdBy:        session.user.id,
        })
        .returning({ id: liveSessions.id });

      await tx.insert(liveSessionQuestions).values(
        resolvedQuestions.map((q) => ({
          sessionId:       newSession.id,
          organizationId:  orgId,
          questionId:      q.questionId,
          sortOrder:       q.sortOrder,
          durationSeconds: q.durationSeconds,
        })),
      );

      return newSession.id;
    });
    if (!sessionId) return { ok: false, error: "Энэ тестийн идэвхтэй сесс аль хэдийн байна." };

    ensureLiveQuizTickRunning();

    // Оролцогчдод лобби нээгдсэнийг мэдэгдэнэ (fire-and-forget). "all" audience динамик —
    // шинэ ажилтан ч хамрагдана. Актор (host) өөрөө notify-д хасагдана (notify дотор).
    void (async () => {
      const audience = await getQuizAudienceUserIds(orgId, quizId, quiz.audienceType);
      const link = `/quiz/live/${sessionId}`;
      const title = scheduledStartAt ? "Уралдаан товлогдлоо" : "Уралдаан эхэлж байна";
      const body = scheduledStartAt
        ? `"${quiz.title}" уралдаан удахгүй эхэлнэ. Лоббид нэгдээрэй.`
        : `"${quiz.title}" уралдааны лобби нээгдлээ. Одоо нэгдээрэй.`;
      await Promise.all(
        audience.map((uid) =>
          notify({
            organizationId: orgId,
            userId:         uid,
            actorId:        session.user.id,
            type:           "quiz_live",
            title,
            body,
            link,
          }),
        ),
      );
    })();

    revalidatePath("/quiz/manage");
    return { ok: true, data: { sessionId } };
  } catch {
    return { ok: false, error: "Сесс үүсгэхэд алдаа гарлаа." };
  }
}

// ── joinLiveSession ────────────────────────────────────────────

export async function joinLiveSession(
  sessionId: string,
): Promise<ActionResult<{ participantId: string; alreadyJoined: boolean }>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [liveSession] = await db
      .select({
        id:                   liveSessions.id,
        quizId:               liveSessions.quizId,
        status:               liveSessions.status,
        currentQuestionIndex: liveSessions.currentQuestionIndex,
        organizationId:       liveSessions.organizationId,
        participantLimit:     liveSessions.participantLimit,
        createdBy:            liveSessions.createdBy,
      })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);

    if (!liveSession) return { ok: false, error: "Сесс олдсонгүй." };

    // Already a participant? (idempotent join + read-only access to a finished session)
    const [existing] = await db
      .select({ id: liveParticipants.id })
      .from(liveParticipants)
      .where(and(
        eq(liveParticipants.sessionId, sessionId),
        eq(liveParticipants.userId, userId),
      ))
      .limit(1);

    // Finished — no new joins; only prior participants (or the host) may view results
    if (liveSession.status === "finished") {
      if (existing) return { ok: true, data: { participantId: existing.id, alreadyJoined: true } };
      if (liveSession.createdBy === userId) return { ok: true, data: { participantId: "", alreadyJoined: true } };
      return { ok: false, error: "Уралдаан дууссан байна. Та энэ уралдаанд оролцоогүй." };
    }

    if (existing) {
      return { ok: true, data: { participantId: existing.id, alreadyJoined: true } };
    }

    // Host (session creator) bypasses targeting check. Бусад нь audience-д хамрагдах ёстой —
    // "all" бол динамик (шинэ ажилтан ч орно), бусад audience snapshot-оор шалгагдана.
    if (liveSession.createdBy !== userId) {
      const [q] = await db
        .select({ audienceType: quizzes.audienceType })
        .from(quizzes)
        .where(and(eq(quizzes.id, liveSession.quizId), eq(quizzes.organizationId, orgId)))
        .limit(1);
      const allowed = q
        ? await isQuizAudienceMember(orgId, liveSession.quizId, userId, q.audienceType)
        : false;
      if (!allowed) return { ok: false, error: "Энэ уралдаан танд оногдоогүй байна." };
    }

    // Лимит шалгалт нь ЗӨВХӨН шинэ элсэлтэд хамаарна (дээр existing null гэдгийг баталсан).
    // Host үл хамаарна. Reconnect/reload (мөр аль хэдийн байгаа) энд ирэхгүй тул слот
    // давхар эзлэхгүй. ГАРСАН хүн мөргүй болсон тул энд ирж, лимит ДАХИН шалгагдана —
    // ингэснээр гарч → өөр хүн орж → буцаж орох замаар лимитийг тойрч болохгүй.
    let participant: { id: string } | undefined;

    if (liveSession.participantLimit !== null && liveSession.createdBy !== userId) {
      // Атомик soft cap: session-scoped advisory xact lock-оор count→insert-ийн race (TOCTOU)-ийг
      // арилгана (feed pin-тэй ижил хэв маяг). Лимиттэй session-д л түгжинэ.
      const outcome = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext(${sessionId}))`);
        const [row] = await tx
          .select({ cnt: sql<number>`cast(count(*) as integer)` })
          .from(liveParticipants)
          .where(eq(liveParticipants.sessionId, sessionId));
        if ((row?.cnt ?? 0) >= liveSession.participantLimit!) {
          return { full: true as const };
        }
        const [p] = await tx
          .insert(liveParticipants)
          .values({
            sessionId,
            organizationId:        orgId,
            userId,
            joinedAtQuestionIndex: liveSession.currentQuestionIndex,
          })
          .onConflictDoNothing()
          .returning({ id: liveParticipants.id });
        return { full: false as const, participant: p };
      });
      if (outcome.full) return { ok: false, error: "Оролцогчийн тоо дүүрсэн байна." };
      participant = outcome.participant;
    } else {
      const [p] = await db
        .insert(liveParticipants)
        .values({
          sessionId,
          organizationId:        orgId,
          userId,
          joinedAtQuestionIndex: liveSession.currentQuestionIndex,
        })
        .onConflictDoNothing()
        .returning({ id: liveParticipants.id });
      participant = p;
    }

    if (!participant) {
      // Conflict — already joined
      const [p] = await db
        .select({ id: liveParticipants.id })
        .from(liveParticipants)
        .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)))
        .limit(1);
      return { ok: true, data: { participantId: p!.id, alreadyJoined: true } };
    }

    // Notify session participants
    const [userRow] = await db
      .select({ firstName: users.firstName, lastName: users.lastName })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    liveQuizEmitter.emitToSession(sessionId, {
      type: "participant_joined",
      userId,
      name: `${userRow?.lastName ?? ""} ${userRow?.firstName ?? ""}`.trim() || "Нэргүй",
    });

    return { ok: true, data: { participantId: participant.id, alreadyJoined: false } };
  } catch {
    return { ok: false, error: "Уралдаанд нэгдэхэд алдаа гарлаа." };
  }
}

// ── startLiveSession ───────────────────────────────────────────

export async function startLiveSession(
  sessionId: string,
): Promise<ActionResult> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const [liveSession] = await db
      .select({ id: liveSessions.id, status: liveSessions.status })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);

    if (!liveSession)                  return { ok: false, error: "Сесс олдсонгүй." };
    if (liveSession.status !== "lobby") return { ok: false, error: "Сесс lobby төлөвт байх ёстой." };

    await doStartSession(sessionId, new Date());
    ensureLiveQuizTickRunning();

    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("quiz-live#startLiveSession", err);
    return { ok: false, error: actionErrorMessage(err, "Уралдаан эхлүүлэхэд алдаа гарлаа.") };
  }
}

// ── leaveLiveSession (оролцогч өөрөө гарах — зөвхөн lobby) ──────

export async function leaveLiveSession(
  sessionId: string,
): Promise<ActionResult> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const authSession = await requireSession();
    const orgId       = await getSessionOrgId();
    const userId      = authSession.user.id;

    const [liveSession] = await db
      .select({ id: liveSessions.id, status: liveSessions.status, createdBy: liveSessions.createdBy })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);

    if (!liveSession)                   return { ok: false, error: "Сесс олдсонгүй." };
    // 🔴 Зөвхөн lobby-д. Эхэлсний дараа гарах боломжгүй (оноо алдагдана, шударга бус).
    if (liveSession.status !== "lobby") return { ok: false, error: "Уралдаан эхэлсэн тул гарах боломжгүй." };

    // liveParticipants мөр устгана (lobby-д liveAnswers хоосон, quiz_attempts live-тай
    // холбоогүй тул snapshot мөргөлдөөнгүй — дахин элсэхэд шинэ мөр үүснэ).
    // EXISTS(lobby) нөхцөл: статус уншсан→устгах хооронд host эхлүүлбэл (TOCTOU) устгал no-op.
    const deleted = await db
      .delete(liveParticipants)
      .where(and(
        eq(liveParticipants.sessionId, sessionId),
        eq(liveParticipants.userId, userId),
        sql`EXISTS (SELECT 1 FROM ${liveSessions} WHERE ${liveSessions.id} = ${sessionId} AND ${liveSessions.status} = 'lobby')`,
      ))
      .returning({ id: liveParticipants.id });

    if (deleted.length > 0) {
      liveQuizEmitter.emitToSession(sessionId, { type: "participant_left", userId });
    }

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Гарахад алдаа гарлаа." };
  }
}

// ── removeParticipant (зохион байгуулагч бусдыг хасах — зөвхөн lobby) ──

export async function removeParticipant(
  sessionId: string,
  targetUserId: string,
): Promise<ActionResult> {
  try {
    const authSession = await requireSession();
    const orgId       = await getSessionOrgId();
    const actorId     = authSession.user.id;

    const [liveSession] = await db
      .select({ id: liveSessions.id, status: liveSessions.status, createdBy: liveSessions.createdBy })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);

    if (!liveSession)                   return { ok: false, error: "Сесс олдсонгүй." };
    // 🔴 Зөвхөн lobby-д. Эхэлсний дараа хэнийг ч хасах боломжгүй.
    if (liveSession.status !== "lobby") return { ok: false, error: "Уралдаан эхэлсэн тул хасах боломжгүй." };

    // Эрх: session эзэмшигч ЭСВЭЛ quiz:manage.
    if (liveSession.createdBy !== actorId) {
      try {
        await requirePermission("quiz:manage");
      } catch {
        return { ok: false, error: "Хандах эрхгүй." };
      }
    }

    // Зохион байгуулагчийг (createdBy) хасах боломжгүй.
    if (targetUserId === liveSession.createdBy) {
      return { ok: false, error: "Зохион байгуулагчийг хасах боломжгүй." };
    }

    // EXISTS(lobby): статус уншсан→устгах хооронд уралдаан эхэлбэл (TOCTOU) устгал no-op.
    const deleted = await db
      .delete(liveParticipants)
      .where(and(
        eq(liveParticipants.sessionId, sessionId),
        eq(liveParticipants.userId, targetUserId),
        sql`EXISTS (SELECT 1 FROM ${liveSessions} WHERE ${liveSessions.id} = ${sessionId} AND ${liveSessions.status} = 'lobby')`,
      ))
      .returning({ id: liveParticipants.id });

    if (deleted.length === 0) return { ok: false, error: "Оролцогч олдсонгүй." };

    // Жагсаалт бүх хүнд шинэчлэгдэнэ + хасагдсан хүнд redirect дохио.
    liveQuizEmitter.emitToSession(sessionId, { type: "participant_left", userId: targetUserId });
    liveQuizEmitter.emitToUser(sessionId, targetUserId, { type: "you_were_removed" });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    actorId,
      actorName:      authSession.user.name ?? null,
      action:         "quiz.live.participant_removed",
      targetType:     "live_session",
      targetId:       sessionId,
      summary:        "Оролцогчийг lobby-с хаслаа",
      metadata:       { removedUserId: targetUserId },
    });

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Оролцогч хасахад алдаа гарлаа." };
  }
}

// ── submitLiveAnswer ───────────────────────────────────────────

export async function submitLiveAnswer(
  sessionId: string,
  questionId: string,
  answerId: string,
): Promise<ActionResult<{ confirmed: true }>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const authSession = await requireSession();
    const orgId       = await getSessionOrgId();
    const userId      = authSession.user.id;
    const now         = new Date();

    // Get participant
    const [participant] = await db
      .select({ id: liveParticipants.id, totalScore: liveParticipants.totalScore })
      .from(liveParticipants)
      .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)))
      .limit(1);
    if (!participant) return { ok: false, error: "Та уралдаанд нэгдээгүй байна." };

    // Get session state
    const [liveSession] = await db
      .select({
        status:               liveSessions.status,
        currentQuestionIndex: liveSessions.currentQuestionIndex,
        questionStartedAt:    liveSessions.questionStartedAt,
        organizationId:       liveSessions.organizationId,
      })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);

    if (!liveSession)                        return { ok: false, error: "Сесс олдсонгүй." };
    if (liveSession.status !== "active")     return { ok: false, error: "Одоогоор асуулт явагдахгүй байна." };
    if (!liveSession.questionStartedAt)      return { ok: false, error: "Асуулт эхлээгүй байна." };

    // Get current question (server-authoritative)
    const [sessionQ] = await db
      .select({ questionId: liveSessionQuestions.questionId, durationSeconds: liveSessionQuestions.durationSeconds })
      .from(liveSessionQuestions)
      .where(eq(liveSessionQuestions.sessionId, sessionId))
      .orderBy(asc(liveSessionQuestions.sortOrder))
      .offset(liveSession.currentQuestionIndex)
      .limit(1);

    if (!sessionQ)                           return { ok: false, error: "Асуулт олдсонгүй." };
    if (sessionQ.questionId !== questionId)  return { ok: false, error: "Буруу асуулт." };

    // Server-side time check — no client time trusted
    const elapsedMs = now.getTime() - liveSession.questionStartedAt.getTime();
    if (elapsedMs >= sessionQ.durationSeconds * 1000) {
      return { ok: false, error: "Хугацаа дууссан байна." };
    }

    // Duplicate check (UNIQUE constraint is the real guard)
    const [existingAnswer] = await db
      .select({ id: liveAnswers.id })
      .from(liveAnswers)
      .where(and(
        eq(liveAnswers.sessionId, sessionId),
        eq(liveAnswers.participantId, participant.id),
        eq(liveAnswers.questionId, questionId),
      ))
      .limit(1);
    if (existingAnswer) return { ok: false, error: "Та аль хэдийн хариулсан байна." };

    // Get correct answer (server-side only)
    const [correctAnswer] = await db
      .select({ id: quizAnswers.id })
      .from(quizAnswers)
      .where(and(eq(quizAnswers.questionId, questionId), eq(quizAnswers.isCorrect, true)))
      .limit(1);

    const isCorrect = correctAnswer?.id === answerId;
    const answerTimeMs = elapsedMs;
    // Speed score: 1000 points for instant correct, 500 for slowest correct, 0 for wrong
    const score = isCorrect
      ? Math.round(1000 * (1 - (answerTimeMs / (sessionQ.durationSeconds * 1000)) * 0.5))
      : 0;

    await db.transaction(async (tx) => {
      await tx.insert(liveAnswers).values({
        sessionId,
        organizationId:   orgId,
        participantId:    participant.id,
        questionId,
        selectedAnswerId: answerId,
        isCorrect,
        answerTimeMs,
        score,
        answeredAt:       now,
      });

      if (score > 0) {
        await tx
          .update(liveParticipants)
          .set({ totalScore: sql`${liveParticipants.totalScore} + ${score}` })
          .where(eq(liveParticipants.id, participant.id));
      }
    });

    // Confirm to user. Оноог зөвхөн ТУХАЙН хэрэглэгчид (emitToUser) дамжуулна — клиент
    // үүнийг stash хийж, question_result дээр л харуулна (answer phase-д UI-д isCorrect
    // задлахгүй). Ингэснээр myScore нь tick-ийн scores query timing/алдагдлаас хамаарахгүй.
    // Оноо (= зөв эсэх) асуулт дуусахаас өмнө илгээгдэхгүй — question_result-ийн scores-оор л очно.
    liveQuizEmitter.emitToUser(sessionId, userId, {
      type:       "answer_confirmed",
      questionId,
      answerId,
    });

    return { ok: true, data: { confirmed: true } };
  } catch {
    return { ok: false, error: "Хариулт илгээхэд алдаа гарлаа." };
  }
}

// ── getLiveSessionState ────────────────────────────────────────

export async function getLiveSessionState(
  sessionId: string,
): Promise<ActionResult<LiveStatePayload>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const authSession = await requireSession();
    const userId      = authSession.user.id;
    const orgId       = await getSessionOrgId();

    // Verify session belongs to org before loading state (cross-tenant guard)
    const [belongs] = await db
      .select({ id: liveSessions.id, createdBy: liveSessions.createdBy })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);
    if (!belongs) return { ok: false, error: "Сесс олдсонгүй." };

    // QUIZ-004: only the host or a joined participant sees the live state (same rule as the SSE stream)
    if (belongs.createdBy !== userId) {
      const [participant] = await db
        .select({ id: liveParticipants.id })
        .from(liveParticipants)
        .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)))
        .limit(1);
      if (!participant) return { ok: false, error: "Та уралдаанд нэгдээгүй байна." };
    }

    const state = await getLiveSessionStatePayload(sessionId, userId, userId);
    if (!state) return { ok: false, error: "Сесс олдсонгүй." };
    return { ok: true, data: state };
  } catch {
    return { ok: false, error: "Сессийн мэдээлэл татахад алдаа гарлаа." };
  }
}

// ── getLiveLeaderboard ─────────────────────────────────────────

export async function getLiveLeaderboard(
  sessionId: string,
): Promise<ActionResult<{ leaderboard: ReturnType<typeof getLeaderboard> extends Promise<infer T> ? T : never; myRank: number | null }>> {
  try {
    await requireModule("quiz");
    const authSession = await requireSession();
    const userId      = authSession.user.id;
    const orgId       = await getSessionOrgId();

    // Verify session belongs to org (cross-tenant guard)
    const [belongs] = await db
      .select({ id: liveSessions.id })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);
    if (!belongs) return { ok: false, error: "Сесс олдсонгүй." };

    const leaderboard = await getLeaderboard(sessionId, 50, await getActiveQuestionId(sessionId));
    const myEntry     = leaderboard.find((e) => e.userId === userId);
    const myRank      = myEntry?.rank ?? null;

    // Trim to top 10 for broadcast, but include user if outside top 10
    const top10 = leaderboard.slice(0, 10);
    const result = myEntry && myEntry.rank > 10 ? [...top10, myEntry] : top10;

    return { ok: true, data: { leaderboard: result, myRank } };
  } catch {
    return { ok: false, error: "Лидерборд татахад алдаа гарлаа." };
  }
}

// ── getLiveReview (review mode after finish) ───────────────────

export type LiveReviewItem = {
  questionIndex:     number;
  questionText:      string;
  categoryName:      string;
  difficulty:        string;
  correctAnswerText: string | null;
  myAnswerText:      string | null;
  isCorrect:         boolean;
  answered:          boolean;
  score:             number;
};

export async function getLiveReview(
  sessionId: string,
): Promise<ActionResult<LiveReviewItem[]>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const authSession = await requireSession();
    const orgId       = await getSessionOrgId();
    const userId      = authSession.user.id;

    // Cross-tenant guard
    const [belongs] = await db
      .select({ id: liveSessions.id, status: liveSessions.status })
      .from(liveSessions)
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);
    if (!belongs) return { ok: false, error: "Сесс олдсонгүй." };
    // QUIZ-003: questions + correct answers only after the competition has finished.
    if (belongs.status !== "finished") return { ok: false, error: "Тэмцээн дуусаагүй байна." };

    const [participant] = await db
      .select({ id: liveParticipants.id })
      .from(liveParticipants)
      .where(and(eq(liveParticipants.sessionId, sessionId), eq(liveParticipants.userId, userId)))
      .limit(1);
    if (!participant) return { ok: true, data: [] };

    // Session questions in order
    const sQs = await db
      .select({ questionId: liveSessionQuestions.questionId, sortOrder: liveSessionQuestions.sortOrder })
      .from(liveSessionQuestions)
      .where(eq(liveSessionQuestions.sessionId, sessionId))
      .orderBy(asc(liveSessionQuestions.sortOrder));
    if (sQs.length === 0) return { ok: true, data: [] };

    const questionIds = sQs.map((q) => q.questionId);

    const [qTexts, answers, myAnswers] = await Promise.all([
      db.select({ id: quizQuestions.id, text: quizQuestions.text, difficulty: quizQuestions.difficulty, categoryName: quizCategories.name })
        .from(quizQuestions)
        .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
        .where(inArray(quizQuestions.id, questionIds)),
      db.select({ id: quizAnswers.id, questionId: quizAnswers.questionId, text: quizAnswers.text, isCorrect: quizAnswers.isCorrect })
        .from(quizAnswers)
        .where(inArray(quizAnswers.questionId, questionIds)),
      db.select({ questionId: liveAnswers.questionId, selectedAnswerId: liveAnswers.selectedAnswerId, isCorrect: liveAnswers.isCorrect, score: liveAnswers.score })
        .from(liveAnswers)
        .where(and(eq(liveAnswers.sessionId, sessionId), eq(liveAnswers.participantId, participant.id))),
    ]);

    const qMetaMap    = new Map(qTexts.map((q) => [q.id, q]));
    const correctMap  = new Map<string, string>();       // questionId → correct answer text
    const answerText  = new Map<string, string>();        // answerId → text
    for (const a of answers) {
      answerText.set(a.id, a.text);
      if (a.isCorrect) correctMap.set(a.questionId, a.text);
    }
    const myAnswerMap = new Map(myAnswers.map((a) => [a.questionId, a]));

    const data: LiveReviewItem[] = sQs.map((q, i) => {
      const mine = myAnswerMap.get(q.questionId);
      const meta = qMetaMap.get(q.questionId);
      return {
        questionIndex:     i,
        questionText:      meta?.text ?? "",
        categoryName:      meta?.categoryName ?? "",
        difficulty:        meta?.difficulty ?? "",
        correctAnswerText: correctMap.get(q.questionId) ?? null,
        myAnswerText:      mine?.selectedAnswerId ? (answerText.get(mine.selectedAnswerId) ?? null) : null,
        isCorrect:         mine?.isCorrect ?? false,
        answered:          !!mine,
        score:             mine?.score ?? 0,
      };
    });

    return { ok: true, data };
  } catch {
    return { ok: false, error: "Дүнг ачаалахад алдаа гарлаа." };
  }
}

// ── getMyLiveSessions ──────────────────────────────────────────

export async function getMyLiveSessions(): Promise<ActionResult<MyLiveSessionItem[]>> {
  try {
    await requireModule("quiz");
    const authSession = await requireSession();
    const orgId       = await getSessionOrgId();
    const userId      = authSession.user.id;

    // Snapshot targeting (units/positions/users). "all" audience нь энд байхгүй байж болзошгүй —
    // доор динамикаар нэмнэ (шинэ ажилтан ч org-wide уралдааныг харна).
    const targeted = await db
      .select({ quizId: quizTargets.quizId })
      .from(quizTargets)
      .where(and(eq(quizTargets.userId, userId), eq(quizTargets.organizationId, orgId)));
    const targetedQuizIds = targeted.map((r) => r.quizId);

    // Надад оногдсон (snapshot) ЭСВЭЛ audienceType="all" бүх published live тест.
    const audienceCond = targetedQuizIds.length > 0
      ? or(inArray(quizzes.id, targetedQuizIds), eq(quizzes.audienceType, "all"))
      : eq(quizzes.audienceType, "all");

    const liveQuizRows = await db
      .select({
        id:              quizzes.id,
        title:           quizzes.title,
        description:     quizzes.description,
        liveStartType:   quizzes.liveStartType,
        liveScheduledAt: quizzes.liveScheduledAt,
      })
      .from(quizzes)
      .where(and(
        eq(quizzes.organizationId, orgId),
        eq(quizzes.mode, "live"),
        eq(quizzes.status, "published"),
        audienceCond,
      ));

    if (liveQuizRows.length === 0) return { ok: true, data: [] };
    const liveQuizIds = liveQuizRows.map((q) => q.id);

    // All sessions (any status), newest first → pick the latest per quiz
    const sessions = await db
      .select({
        id:        liveSessions.id,
        quizId:    liveSessions.quizId,
        status:    liveSessions.status,
        createdAt: liveSessions.createdAt,
      })
      .from(liveSessions)
      .where(and(
        inArray(liveSessions.quizId, liveQuizIds),
        eq(liveSessions.organizationId, orgId),
      ))
      .orderBy(desc(liveSessions.createdAt));

    const latestByQuiz = new Map<string, (typeof sessions)[number]>();
    for (const s of sessions) {
      if (!latestByQuiz.has(s.quizId)) latestByQuiz.set(s.quizId, s);
    }
    const latestSessionIds = [...latestByQuiz.values()].map((s) => s.id);

    // Counts + my participation for the latest sessions
    const [pCounts, myParts, qCounts, allParts] = await Promise.all([
      latestSessionIds.length
        ? db
            .select({ sessionId: liveParticipants.sessionId, cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
            .from(liveParticipants)
            .where(and(inArray(liveParticipants.sessionId, latestSessionIds), eq(liveParticipants.organizationId, orgId)))
            .groupBy(liveParticipants.sessionId)
        : Promise.resolve([] as { sessionId: string; cnt: number }[]),
      latestSessionIds.length
        ? db
            .select({ sessionId: liveParticipants.sessionId, totalScore: liveParticipants.totalScore })
            .from(liveParticipants)
            .where(and(
              inArray(liveParticipants.sessionId, latestSessionIds),
              eq(liveParticipants.userId, userId),
              eq(liveParticipants.organizationId, orgId),
            ))
        : Promise.resolve([] as { sessionId: string; totalScore: number }[]),
      latestSessionIds.length
        ? db
            .select({ sessionId: liveSessionQuestions.sessionId, cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
            .from(liveSessionQuestions)
            .where(and(inArray(liveSessionQuestions.sessionId, latestSessionIds), eq(liveSessionQuestions.organizationId, orgId)))
            .groupBy(liveSessionQuestions.sessionId)
        : Promise.resolve([] as { sessionId: string; cnt: number }[]),
      // Бүх оролцогчийн оноо (миний байр тооцоход) — нэг query, N+1-гүй
      latestSessionIds.length
        ? db
            .select({ sessionId: liveParticipants.sessionId, totalScore: liveParticipants.totalScore })
            .from(liveParticipants)
            .where(and(inArray(liveParticipants.sessionId, latestSessionIds), eq(liveParticipants.organizationId, orgId)))
        : Promise.resolve([] as { sessionId: string; totalScore: number }[]),
    ]);

    const pCountMap = new Map(pCounts.map((r) => [r.sessionId, r.cnt]));
    const myPartMap = new Map(myParts.map((r) => [r.sessionId, r.totalScore]));
    const qCountMap = new Map(qCounts.map((r) => [r.sessionId, r.cnt]));

    // Session бүрийн оноонуудыг бүлэглэж, миний байр = 1 + (надаас өндөр оноотой хүний тоо).
    // Тэнцүү оноотон ижил байр авна (competition ranking).
    const scoresBySession = new Map<string, number[]>();
    for (const p of allParts) {
      const arr = scoresBySession.get(p.sessionId) ?? [];
      arr.push(p.totalScore);
      scoresBySession.set(p.sessionId, arr);
    }
    const myRankMap = new Map<string, number>();
    for (const [sid, myScore] of myPartMap) {
      const scores = scoresBySession.get(sid) ?? [];
      const higher = scores.filter((s) => s > myScore).length;
      myRankMap.set(sid, higher + 1);
    }

    return {
      ok: true,
      data: liveQuizRows.map((q) => {
        const latest = latestByQuiz.get(q.id);
        // Асуулт явагдаж байхад оноо/байр харуулахгүй — өсөлтөөр нь хариулт зөв эсэх ил гарна.
        const hideScore = latest?.status === "active";
        return {
          quizId:           q.id,
          quizTitle:        q.title,
          quizDescription:  q.description,
          sessionId:        latest?.id ?? null,
          sessionStatus:    (latest?.status as MyLiveSessionItem["sessionStatus"]) ?? null,
          liveStartType:    q.liveStartType as "manual" | "scheduled",
          liveScheduledAt:  q.liveScheduledAt,
          questionCount:    latest ? (qCountMap.get(latest.id) ?? 0) : 0,
          participantCount: latest ? (pCountMap.get(latest.id) ?? 0) : 0,
          joined:           latest ? myPartMap.has(latest.id) : false,
          totalScore:       latest && !hideScore ? (myPartMap.get(latest.id) ?? 0) : 0,
          myRank:           latest && !hideScore && myPartMap.has(latest.id) ? (myRankMap.get(latest.id) ?? null) : null,
          sessionDate:      latest?.createdAt ?? null,
        };
      }),
    };
  } catch {
    return { ok: false, error: "Уралдааны жагсаалт татахад алдаа гарлаа." };
  }
}

// ── getActiveLiveSessionsForQuiz ───────────────────────────────

export async function getActiveLiveSessionsForQuiz(
  quizId: string,
): Promise<ActionResult<LiveQuizListItem[]>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const sessions = await db
      .select({
        id:        liveSessions.id,
        status:    liveSessions.status,
        createdAt: liveSessions.createdAt,
      })
      .from(liveSessions)
      .where(and(
        eq(liveSessions.quizId, quizId),
        eq(liveSessions.organizationId, orgId),
        inArray(liveSessions.status, ["lobby", "active", "question_result", "finished"]),
      ));

    if (sessions.length === 0) return { ok: true, data: [] };

    const result: LiveQuizListItem[] = await Promise.all(
      sessions.map(async (s) => {
        const [pCount] = await db
          .select({ cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
          .from(liveParticipants)
          .where(eq(liveParticipants.sessionId, s.id));
        const [qCount] = await db
          .select({ cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
          .from(liveSessionQuestions)
          .where(eq(liveSessionQuestions.sessionId, s.id));
        return {
          sessionId:        s.id,
          status:           s.status,
          participantCount: pCount?.cnt ?? 0,
          totalQuestions:   qCount?.cnt ?? 0,
          createdAt:        s.createdAt,
        };
      }),
    );

    return { ok: true, data: result };
  } catch {
    return { ok: false, error: "Сессийн жагсаалт татахад алдаа гарлаа." };
  }
}
