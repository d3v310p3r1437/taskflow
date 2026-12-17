"use server";

import { eq, and, inArray, sql, desc, lte, gte } from "drizzle-orm";
import { db } from "@/db";
import {
  quizzes, quizComposition, quizTargets, quizAttempts, quizAttemptQuestions,
  quizQuestions, quizAnswers,
} from "@/db/schema/quiz";
import { requireSession, getSessionOrgId, allowWhileGated } from "@/lib/rbac";
import { type ActionResult } from "./types";
import { attemptPercentage } from "@/lib/quiz/attempt-scoring";
import { excludeProtectedCombos } from "@/lib/quiz/practice-pool";
import { requireModule } from "@/lib/modules/state";

// ── Public types ───────────────────────────────────────────────
// Дадлагын тест: сурах зорилготой, хязгааргүй оролдлого, дүн үнэлгээнд ОРОХГҮЙ
// (эцэг quiz нь mode="practice" — үнэлгээ/тайлан mode="standard" л шүүдэг).

export type MyPracticeItem = {
  id:                  string;
  title:               string;
  description:         string | null;
  attemptCount:        number;        // submitted practice attempts
  bestPercentage:      number | null;
  inProgressAttemptId: string | null;
};

export type PracticeAnswerResult = {
  isCorrect:       boolean;
  correctAnswerId: string | null;
  explanation:     string | null;
  pointsEarned:    number;
};

export type PracticeFinishResult = {
  score:        number;
  maxScore:     number;
  percentage:   number;
  correctCount: number;
  totalCount:   number;
};

const NOT_PRACTICE = "Энэ нь дадлагын тест биш байна.";

// ── getMyPracticeQuizzes ───────────────────────────────────────

export async function getMyPracticeQuizzes(): Promise<ActionResult<MyPracticeItem[]>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const targeted = await db
      .select({ quizId: quizTargets.quizId })
      .from(quizTargets)
      .where(and(
        eq(quizTargets.userId, userId),
        eq(quizTargets.organizationId, orgId),
      ));
    if (targeted.length === 0) return { ok: true, data: [] };
    const quizIds = targeted.map((r) => r.quizId);

    const rows = await db
      .select({
        id:          quizzes.id,
        title:       quizzes.title,
        description: quizzes.description,
        availableFrom: quizzes.availableFrom,
        availableTo:   quizzes.availableTo,
      })
      .from(quizzes)
      .where(and(
        inArray(quizzes.id, quizIds),
        eq(quizzes.organizationId, orgId),
        eq(quizzes.status, "published"),
        eq(quizzes.mode, "practice"),
      ))
      .orderBy(desc(quizzes.createdAt));

    if (rows.length === 0) return { ok: true, data: [] };

    // Хугацааны интервал тохируулсан бол хүндэтгэнэ (default нь now/2099 = хязгааргүй)
    const now = new Date();
    const openRows = rows.filter((q) => now >= q.availableFrom && now <= q.availableTo);
    if (openRows.length === 0) return { ok: true, data: [] };
    const openIds = openRows.map((r) => r.id);

    const attempts = await db
      .select({
        quizId:     quizAttempts.quizId,
        id:         quizAttempts.id,
        status:     quizAttempts.status,
        percentage: quizAttempts.percentage,
      })
      .from(quizAttempts)
      .where(and(
        inArray(quizAttempts.quizId, openIds),
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.organizationId, orgId),
      ));

    const byQuiz = new Map<string, typeof attempts>();
    for (const a of attempts) {
      if (!byQuiz.has(a.quizId)) byQuiz.set(a.quizId, []);
      byQuiz.get(a.quizId)!.push(a);
    }

    return {
      ok: true,
      data: openRows.map((q) => {
        const list       = byQuiz.get(q.id) ?? [];
        const done       = list.filter((a) => a.status !== "in_progress");
        const inProgress = list.find((a) => a.status === "in_progress");
        return {
          id:                  q.id,
          title:               q.title,
          description:         q.description,
          attemptCount:        done.length,
          bestPercentage:      done.length > 0 ? Math.max(...done.map((a) => a.percentage)) : null,
          inProgressAttemptId: inProgress?.id ?? null,
        };
      }),
    };
  } catch {
    return { ok: false, error: "Дадлагын тест татахад алдаа гарлаа." };
  }
}

// ── startPracticeAttempt ───────────────────────────────────────
// Хязгааргүй оролдлого (max_attempts шалгахгүй). in_progress байвал үргэлжлүүлнэ.

export async function startPracticeAttempt(quizId: string): Promise<ActionResult<{ attemptId: string }>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;
    const now     = new Date();

    const [quiz] = await db
      .select()
      .from(quizzes)
      .where(and(eq(quizzes.id, quizId), eq(quizzes.organizationId, orgId)))
      .limit(1);

    if (!quiz)                       return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.mode !== "practice")    return { ok: false, error: "Энэ нь дадлагын тест биш байна." };
    if (quiz.status !== "published") return { ok: false, error: "Тест нийтлэгдсэн байх ёстой." };
    if (now < quiz.availableFrom)    return { ok: false, error: "Тест эхлэх хугацаа болоогүй байна." };
    if (now > quiz.availableTo)      return { ok: false, error: "Тестийн хугацаа дууссан байна." };

    const [target] = await db
      .select({ id: quizTargets.id })
      .from(quizTargets)
      .where(and(eq(quizTargets.quizId, quizId), eq(quizTargets.userId, userId)))
      .limit(1);
    if (!target) return { ok: false, error: "Энэ тест танд оногдоогүй байна." };

    const compRows = await db
      .select()
      .from(quizComposition)
      .where(eq(quizComposition.quizId, quizId));
    if (compRows.length === 0) return { ok: false, error: "Тестийн найрлага хоосон байна." };

    // Шийдвэр 5 (4.7): нийтлэгдсэн жинхэнэ/заавал тестийн найрлагад орсон ангилал+түвшний асуултыг
    // дадлагад сугалахгүй — эс бол дадлагаар хариултыг цуглуулж болно.
    const protectedRows = await db
      .select({ categoryId: quizComposition.categoryId, difficulty: quizComposition.difficulty })
      .from(quizComposition)
      .innerJoin(quizzes, eq(quizzes.id, quizComposition.quizId))
      .where(and(
        eq(quizzes.organizationId, orgId),
        eq(quizzes.status, "published"),
        inArray(quizzes.mode, ["standard", "compliance"]),
        lte(quizzes.availableFrom, now),
        gte(quizzes.availableTo, now),
      ));
    const practiceComps = excludeProtectedCombos(compRows, protectedRows);
    if (practiceComps.length === 0) {
      return { ok: false, error: "Энэ дадлагын асуултууд одоо явагдаж буй тесттэй давхцаж байгаа тул түр боломжгүй. Тест дууссаны дараа дахин оролдоно уу." };
    }

    type TxResult =
      | { kind: "resume"; attemptId: string }
      | { kind: "new";    attemptId: string }
      | { kind: "noqs" };

    const txResult: TxResult = await db.transaction(async (tx) => {
      // Нэг (quizId, userId) хосын зэрэг дуудалтыг serialize (давхар in_progress-оос сэргийлнэ)
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${quizId + ":" + userId})::bigint)`,
      );

      const [existing] = await tx
        .select({ id: quizAttempts.id })
        .from(quizAttempts)
        .where(and(
          eq(quizAttempts.quizId, quizId),
          eq(quizAttempts.userId, userId),
          eq(quizAttempts.organizationId, orgId),
          eq(quizAttempts.status, "in_progress"),
        ))
        .limit(1);
      if (existing) return { kind: "resume" as const, attemptId: existing.id };

      // Оролдлогын дугаар (түүхэнд) — хязгааргүй, зөвхөн дугаарлана
      const [countRow] = await tx
        .select({ cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
        .from(quizAttempts)
        .where(and(
          eq(quizAttempts.quizId, quizId),
          eq(quizAttempts.userId, userId),
          eq(quizAttempts.organizationId, orgId),
          inArray(quizAttempts.status, ["submitted", "expired"]),
        ));
      const completedCount = Number(countRow?.cnt ?? 0);

      const selectedQuestions: { questionId: string; sortOrder: number }[] = [];
      let globalOrder = 0;
      for (const comp of practiceComps) {
        const available: { id: string }[] = await tx
          .select({ id: quizQuestions.id })
          .from(quizQuestions)
          .where(and(
            eq(quizQuestions.organizationId, orgId),
            eq(quizQuestions.categoryId, comp.categoryId),
            eq(quizQuestions.difficulty, comp.difficulty),
            eq(quizQuestions.isActive, true),
          ))
          .orderBy(sql`random()`)
          .limit(comp.questionCount);
        for (const q of available) {
          selectedQuestions.push({ questionId: q.id, sortOrder: globalOrder++ });
        }
      }
      if (selectedQuestions.length === 0) return { kind: "noqs" as const };

      const [newAttempt] = await tx
        .insert(quizAttempts)
        .values({
          quizId,
          organizationId: orgId,
          userId,
          attemptNumber:  completedCount + 1,
          startedAt:      now,
          status:         "in_progress",
        })
        .returning({ id: quizAttempts.id });

      await tx.insert(quizAttemptQuestions).values(
        selectedQuestions.map((q) => ({
          attemptId:      newAttempt.id,
          organizationId: orgId,
          questionId:     q.questionId,
          sortOrder:      q.sortOrder,
        })),
      );

      return { kind: "new" as const, attemptId: newAttempt.id };
    });

    if (txResult.kind === "noqs") {
      return { ok: false, error: "Тестийн асуулт хүрэлцэхгүй байна. Удирдлагатай холбоо барина уу." };
    }
    return { ok: true, data: { attemptId: txResult.attemptId } };
  } catch {
    return { ok: false, error: "Дадлага эхлүүлэхэд алдаа гарлаа." };
  }
}

// ── submitPracticeAnswer ───────────────────────────────────────
// Хариулмагц ШУУД зөв/буруу + тайлбар буцаана (сурах зорилготой).
// Дахин хариулахыг түгжинэ — эхний хариулт эцсийнх (шударга оноо).

export async function submitPracticeAnswer(
  attemptId: string,
  attemptQuestionId: string,
  answerId: string,
): Promise<ActionResult<PracticeAnswerResult>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({
        id:     quizAttempts.id,
        status: quizAttempts.status,
        userId: quizAttempts.userId,
        quizId: quizAttempts.quizId,
        mode:   quizzes.mode,
      })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt)                         return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId)        return { ok: false, error: "Хандах эрхгүй." };
    // SEC-006: answers are revealed per question only for practice quizzes — never a standard/compliance attempt.
    if (attempt.mode !== "practice")      return { ok: false, error: NOT_PRACTICE };
    if (attempt.status !== "in_progress") return { ok: false, error: "Оролдлого дууссан байна." };

    // Асуулт энэ оролдлогод хамаарах эсэх + мэдээлэл
    const [aq] = await db
      .select({
        id:               quizAttemptQuestions.id,
        questionId:       quizAttemptQuestions.questionId,
        selectedAnswerId: quizAttemptQuestions.selectedAnswerId,
        isCorrect:        quizAttemptQuestions.isCorrect,
        pointsEarned:     quizAttemptQuestions.pointsEarned,
        points:           quizQuestions.points,
        explanation:      quizQuestions.explanation,
      })
      .from(quizAttemptQuestions)
      .innerJoin(quizQuestions, eq(quizAttemptQuestions.questionId, quizQuestions.id))
      .where(and(
        eq(quizAttemptQuestions.id, attemptQuestionId),
        eq(quizAttemptQuestions.attemptId, attemptId),
      ))
      .limit(1);
    if (!aq) return { ok: false, error: "Асуулт олдсонгүй." };

    // Зөв хариултыг сервер талд тодорхойлно
    const [correct] = await db
      .select({ id: quizAnswers.id })
      .from(quizAnswers)
      .where(and(
        eq(quizAnswers.questionId, aq.questionId),
        eq(quizAnswers.isCorrect, true),
        eq(quizAnswers.organizationId, orgId),
      ))
      .limit(1);
    const correctAnswerId = correct?.id ?? null;

    // Аль хэдийн хариулсан бол хадгалсан үр дүнг буцаана (түгжигдсэн)
    if (aq.selectedAnswerId) {
      return {
        ok: true,
        data: {
          isCorrect:       aq.isCorrect ?? false,
          correctAnswerId,
          explanation:     aq.explanation,
          pointsEarned:    aq.pointsEarned,
        },
      };
    }

    // Сонгосон хариулт энэ асуултынх мөн эсэхийг батлана
    const [chosen] = await db
      .select({ id: quizAnswers.id })
      .from(quizAnswers)
      .where(and(
        eq(quizAnswers.id, answerId),
        eq(quizAnswers.questionId, aq.questionId),
        eq(quizAnswers.organizationId, orgId),
      ))
      .limit(1);
    if (!chosen) return { ok: false, error: "Хариулт олдсонгүй." };

    const isCorrect    = correctAnswerId != null && answerId === correctAnswerId;
    const pts          = aq.points ?? 1;
    const pointsEarned = isCorrect ? pts : 0;

    await db
      .update(quizAttemptQuestions)
      .set({ selectedAnswerId: answerId, isCorrect, pointsEarned, pointsPossible: pts, correctAnswerId }) // QUIZ-005 snapshot
      .where(eq(quizAttemptQuestions.id, attemptQuestionId));

    return {
      ok: true,
      data: { isCorrect, correctAnswerId, explanation: aq.explanation, pointsEarned },
    };
  } catch {
    return { ok: false, error: "Хариулт хадгалахад алдаа гарлаа." };
  }
}

// ── finishPracticeAttempt ──────────────────────────────────────
// Аль хэдийн үнэлэгдсэн мөрүүдээс нийт оноо бодож submitted болгоно.

export async function finishPracticeAttempt(
  attemptId: string,
): Promise<ActionResult<PracticeFinishResult>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({ id: quizAttempts.id, status: quizAttempts.status, userId: quizAttempts.userId, mode: quizzes.mode })
      .from(quizAttempts)
      .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
      .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt)                  return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    // SEC-006: must not close (and score) a standard/compliance attempt with practice rules.
    if (attempt.mode !== "practice") return { ok: false, error: NOT_PRACTICE };

    const rows = await db
      .select({
        isCorrect:    quizAttemptQuestions.isCorrect,
        pointsEarned: quizAttemptQuestions.pointsEarned,
        points:       quizQuestions.points,
        pointsPossible: quizAttemptQuestions.pointsPossible,
      })
      .from(quizAttemptQuestions)
      .innerJoin(quizQuestions, eq(quizAttemptQuestions.questionId, quizQuestions.id))
      .where(eq(quizAttemptQuestions.attemptId, attemptId));

    let score = 0, maxScore = 0, correctCount = 0;
    for (const r of rows) {
      score    += r.pointsEarned;
      maxScore += r.pointsPossible ?? r.points ?? 1;
      if (r.isCorrect) correctCount++;
    }
    const totalCount = rows.length;
    const percentage = attemptPercentage(score, maxScore); // QUIZ-013

    // Аль хэдийн дууссан бол хадгалсныг буцаана (давхар дуудалт хамгаалалт)
    if (attempt.status === "in_progress") {
      await db
        .update(quizAttempts)
        .set({ status: "submitted", submittedAt: new Date(), score, maxScore, percentage, passed: false })
        .where(eq(quizAttempts.id, attemptId));
    }

    return { ok: true, data: { score, maxScore, percentage, correctCount, totalCount } };
  } catch {
    return { ok: false, error: "Дадлага дуусгахад алдаа гарлаа." };
  }
}
