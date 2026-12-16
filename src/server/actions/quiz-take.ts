"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray, asc, sql, desc } from "drizzle-orm";
import { db, type DbTransaction } from "@/db";
import {
  quizzes, quizComposition, quizTargets, quizAttempts, quizAttemptQuestions,
  quizQuestions, quizAnswers,
} from "@/db/schema/quiz";
import { requireSession, getSessionOrgId, allowWhileGated } from "@/lib/rbac";
import { type ActionResult } from "./types";
import { scoreAttemptQuestions } from "@/lib/quiz/attempt-scoring";
import { getUserComplianceQuizzes, isQuizTakeMember } from "@/lib/quiz/compliance-audience";
import { mayRevealAnswers } from "@/lib/quiz/answer-reveal";
import { requireModule } from "@/lib/modules/state";

// ── Public types ───────────────────────────────────────────────

export type MyQuizItem = {
  id: string;
  title: string;
  description: string | null;
  availableFrom: Date;
  availableTo: Date;
  durationMinutes: number;
  passThreshold: number;
  maxAttempts: number;
  certificateEnabled: boolean;
  status: string;
  // Per-user state
  attemptCount: number;         // submitted + expired count
  bestPercentage: number | null;
  passed: boolean;
  inProgressAttemptId: string | null;
  windowOpen: boolean;          // now is within available_from/to
};

// Compliance (заавал) тест: тэнцтэл систем хаагдана. Хязгааргүй дахин.
export type MyComplianceItem = {
  id: string;
  title: string;
  description: string | null;
  durationMinutes: number;
  passThreshold: number;
  certificateEnabled: boolean;
  complianceDueAt: Date | null;
  attemptCount: number;
  bestPercentage: number | null;
  passed: boolean;
  inProgressAttemptId: string | null;
  passedAttemptId: string | null;  // гэрчилгээ/дүн харах холбоос
  locked: boolean;   // due_at хэтэрсэн ба тэнцээгүй → систем хаагдсан
};

export type AttemptQuestion = {
  attemptQuestionId: string;
  questionId:        string;
  questionText:      string;
  questionImageUrl:  string | null;
  explanation:       string | null;  // always null during attempt, filled in result
  sortOrder:         number;
  selectedAnswerId:  string | null;
  answers: {
    id:   string;
    text: string;
    imageUrl: string | null;
    sortOrder: number;
    // isCorrect: NEVER included during active attempt
  }[];
};

export type AttemptResultQuestion = AttemptQuestion & {
  isCorrect:     boolean | null;
  pointsEarned:  number;
  correctAnswerId: string | null;
};

export type AttemptResult = {
  attemptId:          string;
  quizId:             string;
  quizTitle:          string;
  attemptNumber:      number;
  startedAt:          Date;
  submittedAt:        Date | null;
  score:              number;
  maxScore:           number;
  percentage:         number;
  passed:             boolean;
  status:             string;
  passThreshold:      number;
  resultVisibility:   string;
  certificateEnabled: boolean;
  // Only populated when resultVisibility="answers" ("answers_pending" = hidden for now, QUIZ-002)
  questions:          AttemptResultQuestion[];
};

// ── Internal: check if attempt is expired ─────────────────────

function isExpired(startedAt: Date, durationMinutes: number): boolean {
  const expiresAt = new Date(startedAt.getTime() + durationMinutes * 60 * 1000);
  return new Date() > expiresAt;
}

// ── Internal: score and finalize an attempt ───────────────────

async function finalizeAttempt(
  tx: DbTransaction,
  attemptId: string,
  orgId: string,
  status: "submitted" | "expired",
): Promise<{ score: number; maxScore: number; percentage: number; passed: boolean }> {
  // QUIZ-013: lock the attempt; a concurrent submit/expiry that already finalized it wins and its
  // stored result is returned unchanged (no second scoring, no status overwrite).
  const [attempt] = await tx
    .select({
      quizId: quizAttempts.quizId, status: quizAttempts.status,
      score: quizAttempts.score, maxScore: quizAttempts.maxScore,
      percentage: quizAttempts.percentage, passed: quizAttempts.passed,
    })
    .from(quizAttempts)
    .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.organizationId, orgId)))
    .for("update");
  if (attempt.status !== "in_progress") {
    return {
      score: attempt.score ?? 0, maxScore: attempt.maxScore ?? 0,
      percentage: attempt.percentage ?? 0, passed: attempt.passed ?? false,
    };
  }

  const [quizRow] = await tx
    .select({ passThreshold: quizzes.passThreshold })
    .from(quizzes)
    .where(eq(quizzes.id, attempt.quizId))
    .limit(1);

  const passThreshold = quizRow?.passThreshold ?? 80;

  // Get all snapshot questions + selected answers
  const aqRows: { id: string; questionId: string; selectedAnswerId: string | null; points: number }[] =
    await tx
      .select({
        id:               quizAttemptQuestions.id,
        questionId:       quizAttemptQuestions.questionId,
        selectedAnswerId: quizAttemptQuestions.selectedAnswerId,
        points:           quizQuestions.points,
      })
      .from(quizAttemptQuestions)
      .innerJoin(quizQuestions, eq(quizAttemptQuestions.questionId, quizQuestions.id))
      .where(eq(quizAttemptQuestions.attemptId, attemptId));

  if (aqRows.length === 0) {
    await tx
      .update(quizAttempts)
      .set({ status, submittedAt: new Date(), score: 0, maxScore: 0, percentage: 0, passed: false })
      .where(eq(quizAttempts.id, attemptId));
    return { score: 0, maxScore: 0, percentage: 0, passed: false };
  }

  // Fetch correct answer IDs for all questions in one query
  const qIds = aqRows.map((r) => r.questionId);
  const correctAnswers: { questionId: string; id: string }[] =
    await tx
      .select({ questionId: quizAnswers.questionId, id: quizAnswers.id })
      .from(quizAnswers)
      .where(and(
        inArray(quizAnswers.questionId, qIds),
        eq(quizAnswers.isCorrect, true),
        eq(quizAnswers.organizationId, orgId),
      ));

  const correctMap = new Map(correctAnswers.map((a) => [a.questionId, a.id]));

  const { score, maxScore, percentage, passed, updates } = scoreAttemptQuestions(aqRows, correctMap, passThreshold);

  await Promise.all([
    ...updates.map((u) =>
      tx.update(quizAttemptQuestions)
        // QUIZ-005 / Q-14: оноо ба зөв хариултыг илгээх мөчид snapshot-лоно
        .set({ isCorrect: u.isCorrect, pointsEarned: u.pointsEarned, pointsPossible: u.pointsPossible, correctAnswerId: u.correctAnswerId })
        .where(eq(quizAttemptQuestions.id, u.id))
    ),
    tx.update(quizAttempts)
      .set({ status, submittedAt: new Date(), score, maxScore, percentage, passed })
      .where(eq(quizAttempts.id, attemptId)),
  ]);

  return { score, maxScore, percentage, passed };
}

// ── getMyQuizzes ───────────────────────────────────────────────

export async function getMyQuizzes(): Promise<ActionResult<MyQuizItem[]>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;
    const now     = new Date();

    // Quizzes where the user is in quiz_targets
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
      .select()
      .from(quizzes)
      .where(and(
        inArray(quizzes.id, quizIds),
        eq(quizzes.organizationId, orgId),
        eq(quizzes.status, "published"),
        eq(quizzes.mode, "standard"),   // live тест энд харагдахгүй — MyLiveSessionList руу
      ))
      .orderBy(desc(quizzes.availableFrom));

    if (rows.length === 0) return { ok: true, data: [] };

    // Get all attempts for this user across these quizzes
    const attempts = await db
      .select({
        quizId:        quizAttempts.quizId,
        id:            quizAttempts.id,
        status:        quizAttempts.status,
        percentage:    quizAttempts.percentage,
        passed:        quizAttempts.passed,
      })
      .from(quizAttempts)
      .where(and(
        inArray(quizAttempts.quizId, quizIds),
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.organizationId, orgId),
      ));

    const attemptsByQuiz = new Map<string, typeof attempts>();
    for (const a of attempts) {
      if (!attemptsByQuiz.has(a.quizId)) attemptsByQuiz.set(a.quizId, []);
      attemptsByQuiz.get(a.quizId)!.push(a);
    }

    return {
      ok: true,
      data: rows.map((q) => {
        const userAttempts  = attemptsByQuiz.get(q.id) ?? [];
        const done          = userAttempts.filter((a) => a.status !== "in_progress");
        const inProgress    = userAttempts.find((a) => a.status === "in_progress");
        const bestPct       = done.length > 0 ? Math.max(...done.map((a) => a.percentage)) : null;
        const anyPassed     = done.some((a) => a.passed);
        const windowOpen    = now >= q.availableFrom && now <= q.availableTo;

        return {
          id:                  q.id,
          title:               q.title,
          description:         q.description,
          availableFrom:       q.availableFrom,
          availableTo:         q.availableTo,
          durationMinutes:     q.durationMinutes,
          passThreshold:       q.passThreshold,
          maxAttempts:         q.maxAttempts,
          certificateEnabled:  q.certificateEnabled,
          status:              q.status,
          attemptCount:        done.length,
          bestPercentage:      bestPct,
          passed:              anyPassed,
          inProgressAttemptId: inProgress?.id ?? null,
          windowOpen,
        };
      }),
    };
  } catch {
    return { ok: false, error: "Тестүүд татахад алдаа гарлаа." };
  }
}

// ── startAttempt ───────────────────────────────────────────────

export async function startAttempt(quizId: string): Promise<ActionResult<{
  attemptId: string;
  startedAt: Date;
  durationMinutes: number;
  questions: AttemptQuestion[];
}>> {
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

    if (!quiz)                         return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.status !== "published")   return { ok: false, error: "Тест нийтлэгдсэн байх ёстой." };
    if (now < quiz.availableFrom)      return { ok: false, error: "Тест эхэлх хугацаа болоогүй байна." };
    if (now > quiz.availableTo)        return { ok: false, error: "Тестийн хугацаа дууссан байна." };

    // QUIZ-008: compliance тестийн аудитори динамик (шинэ ажилтан), бусад нь quiz_targets
    if (!(await isQuizTakeMember(quizId, quiz.mode, userId, orgId))) {
      return { ok: false, error: "Энэ тест танд оногдоогүй байна." };
    }

    // Composition rows — published тест дээр өөрчлөгдөхгүй, lock-оос өмнө авна
    const compRows = await db
      .select()
      .from(quizComposition)
      .where(eq(quizComposition.quizId, quizId));

    if (compRows.length === 0) return { ok: false, error: "Тестийн найрлага хоосон байна." };

    // Locked transaction: in_progress + count re-check → create (хоёр зэрэг дуудалтыг serialize хийнэ)
    type TxResult =
      | { kind: "resume"; attemptId: string; startedAt: Date }
      | { kind: "new";    attemptId: string; startedAt: Date }
      | { kind: "maxed" }
      | { kind: "noqs" };

    const txResult: TxResult = await db.transaction(async (tx) => {
      // Нэг (quizId, userId) хосын зэрэг дуудалтыг serialized болгоно
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${quizId + ":" + userId})::bigint)`,
      );

      // in_progress re-check (lock дотор — хоёр дахь дуудалт энд зогсоно)
      const [existing] = await tx
        .select({ id: quizAttempts.id, startedAt: quizAttempts.startedAt })
        .from(quizAttempts)
        .where(and(
          eq(quizAttempts.quizId, quizId),
          eq(quizAttempts.userId, userId),
          eq(quizAttempts.organizationId, orgId),
          eq(quizAttempts.status, "in_progress"),
        ))
        .limit(1);

      if (existing) {
        if (isExpired(existing.startedAt, quiz.durationMinutes)) {
          await finalizeAttempt(tx, existing.id, orgId, "expired");
          // expired болгоод доош үргэлжлэн шинэ attempt үүсгэнэ
        } else {
          return { kind: "resume" as const, attemptId: existing.id, startedAt: existing.startedAt };
        }
      }

      // max_attempts re-check (lock дотор — race-free)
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
      // Compliance (заавал) тест — хязгааргүй дахин (max_attempts үл хэрэгсэнэ):
      // тэнцтэл систем хаагдсан хэвээр тул дахин өгөх боломж нээлттэй байх ёстой.
      if (quiz.mode !== "compliance" && completedCount >= quiz.maxAttempts) {
        return { kind: "maxed" as const };
      }

      // Random question selection — tx дотор consistent snapshot авна
      const selectedQuestions: { questionId: string; sortOrder: number }[] = [];
      let globalOrder = 0;

      for (const comp of compRows) {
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

        // QUIZ-009: найрлага дутвал чимээгүй цөөн асуулттай оролдлого үүсгэхгүй —
        // дутуу асуулттай «тэнцсэн» дүн буруу тул алдаа өгнө.
        if (available.length < comp.questionCount) return { kind: "noqs" as const };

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

      return { kind: "new" as const, attemptId: newAttempt.id, startedAt: now };
    });

    if (txResult.kind === "maxed") {
      return { ok: false, error: `Оролдлогын тоо хэтэрсэн байна. Хамгийн ихдээ ${quiz.maxAttempts} оролдлого зөвшөөрнө.` };
    }
    if (txResult.kind === "noqs") {
      return { ok: false, error: "Тестийн асуулт хүрэлцэхгүй байна. Удирдлагатай холбоо барина уу." };
    }

    const { attemptId, startedAt } = txResult;
    const questions = await loadAttemptQuestions(attemptId, orgId, false);
    return { ok: true, data: { attemptId, startedAt, durationMinutes: quiz.durationMinutes, questions } };
  } catch {
    return { ok: false, error: "Тест эхлүүлэхэд алдаа гарлаа." };
  }
}

// ── submitAnswer ───────────────────────────────────────────────

export async function submitAnswer(
  attemptId: string,
  attemptQuestionId: string,
  answerId: string | null,
): Promise<ActionResult> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({
        id:             quizAttempts.id,
        status:         quizAttempts.status,
        startedAt:      quizAttempts.startedAt,
        quizId:         quizAttempts.quizId,
        userId:         quizAttempts.userId,
      })
      .from(quizAttempts)
      .where(and(
        eq(quizAttempts.id, attemptId),
        eq(quizAttempts.organizationId, orgId),
      ))
      .limit(1);

    if (!attempt)             return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "in_progress") return { ok: false, error: "Оролдлого дууссан байна." };

    // Server-side expiry check
    const [quiz] = await db
      .select({ durationMinutes: quizzes.durationMinutes })
      .from(quizzes)
      .where(eq(quizzes.id, attempt.quizId))
      .limit(1);

    if (quiz && isExpired(attempt.startedAt, quiz.durationMinutes)) {
      await db.transaction(async (tx) => {
        await finalizeAttempt(tx, attemptId, orgId, "expired");
      });
      return { ok: false, error: "Тестийн хугацаа дууссан байна. Автомат хаагдлаа." };
    }

    // Validate question belongs to this attempt
    const [aq] = await db
      .select({ id: quizAttemptQuestions.id, questionId: quizAttemptQuestions.questionId })
      .from(quizAttemptQuestions)
      .where(and(
        eq(quizAttemptQuestions.id, attemptQuestionId),
        eq(quizAttemptQuestions.attemptId, attemptId),
      ))
      .limit(1);
    if (!aq) return { ok: false, error: "Асуулт олдсонгүй." };


    // QUIZ-013: write only while the attempt is still open. FOR SHARE conflicts with
    // finalizeAttempt's FOR UPDATE, so an answer can't land after scoring.
    const saved = await db.transaction(async (tx) => {
      const [open] = await tx
        .select({ id: quizAttempts.id })
        .from(quizAttempts)
        .where(and(eq(quizAttempts.id, attemptId), eq(quizAttempts.status, "in_progress")))
        .for("share");
      if (!open) return false;
      // QUIZ-013: сонгосон хариулт тухайн асуултынх эсэх. FOR SHARE — updateQuestion зэрэг
      // энэ хариултыг устгаж dangling selected_answer_id үлдээхээс сэргийлнэ.
      if (answerId !== null) {
        const [chosen] = await tx
          .select({ id: quizAnswers.id })
          .from(quizAnswers)
          .where(and(eq(quizAnswers.id, answerId), eq(quizAnswers.questionId, aq.questionId), eq(quizAnswers.organizationId, orgId)))
          .for("share");
        if (!chosen) return "bad_answer" as const;
      }
      await tx
        .update(quizAttemptQuestions)
        .set({ selectedAnswerId: answerId })
        .where(eq(quizAttemptQuestions.id, attemptQuestionId));
      return true;
    });
    if (saved === "bad_answer") return { ok: false, error: "Хариулт олдсонгүй." };
    if (!saved) return { ok: false, error: "Оролдлого дууссан байна." };

    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хариулт хадгалахад алдаа гарлаа." };
  }
}

// ── submitAttempt ──────────────────────────────────────────────

export async function submitAttempt(attemptId: string): Promise<ActionResult<{
  score: number;
  maxScore: number;
  percentage: number;
  passed: boolean;
}>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({
        id:        quizAttempts.id,
        status:    quizAttempts.status,
        startedAt: quizAttempts.startedAt,
        quizId:    quizAttempts.quizId,
        userId:    quizAttempts.userId,
      })
      .from(quizAttempts)
      .where(and(
        eq(quizAttempts.id, attemptId),
        eq(quizAttempts.organizationId, orgId),
      ))
      .limit(1);

    if (!attempt)                  return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "in_progress") {
      // Already submitted — return existing result
      const [existing] = await db
        .select({ score: quizAttempts.score, maxScore: quizAttempts.maxScore, percentage: quizAttempts.percentage, passed: quizAttempts.passed })
        .from(quizAttempts)
        .where(eq(quizAttempts.id, attemptId))
        .limit(1);
      return { ok: true, data: { score: existing?.score ?? 0, maxScore: existing?.maxScore ?? 0, percentage: existing?.percentage ?? 0, passed: existing?.passed ?? false } };
    }

    // Check expiry to determine final status
    const [quiz] = await db
      .select({ durationMinutes: quizzes.durationMinutes })
      .from(quizzes)
      .where(eq(quizzes.id, attempt.quizId))
      .limit(1);

    const finalStatus = quiz && isExpired(attempt.startedAt, quiz.durationMinutes) ? "expired" : "submitted";

    const result = await db.transaction(async (tx) => {
      return finalizeAttempt(tx, attemptId, orgId, finalStatus);
    });

    revalidatePath("/quiz");
    return { ok: true, data: result };
  } catch {
    return { ok: false, error: "Тест дуусгахад алдаа гарлаа." };
  }
}

// ── getAttemptResult ───────────────────────────────────────────

export async function getAttemptResult(attemptId: string): Promise<ActionResult<AttemptResult>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({
        id:            quizAttempts.id,
        quizId:        quizAttempts.quizId,
        attemptNumber: quizAttempts.attemptNumber,
        startedAt:     quizAttempts.startedAt,
        submittedAt:   quizAttempts.submittedAt,
        score:         quizAttempts.score,
        maxScore:      quizAttempts.maxScore,
        percentage:    quizAttempts.percentage,
        passed:        quizAttempts.passed,
        status:        quizAttempts.status,
        userId:        quizAttempts.userId,
      })
      .from(quizAttempts)
      .where(and(
        eq(quizAttempts.id, attemptId),
        eq(quizAttempts.organizationId, orgId),
      ))
      .limit(1);

    if (!attempt)                  return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };

    // Must be submitted/expired to view result
    if (attempt.status === "in_progress") {
      return { ok: false, error: "Тест дуусгаагүй байна." };
    }

    const [quiz] = await db
      .select({
        title:              quizzes.title,
        passThreshold:      quizzes.passThreshold,
        resultVisibility:   quizzes.resultVisibility,
        certificateEnabled: quizzes.certificateEnabled,
        mode:               quizzes.mode,
        status:             quizzes.status,
        maxAttempts:        quizzes.maxAttempts,
        availableTo:        quizzes.availableTo,
      })
      .from(quizzes)
      .where(and(eq(quizzes.id, attempt.quizId), eq(quizzes.organizationId, orgId)))
      .limit(1);
    if (!quiz) return { ok: false, error: "Тест олдсонгүй." };

    // QUIZ-002: correct answers only once they can no longer help a later attempt.
    let includeAnswers = false;
    if (quiz.resultVisibility === "answers") {
      const [stats] = await db
        .select({
          completed: sql<number>`cast(count(*) filter (where ${quizAttempts.status} in ('submitted','expired')) as integer)`,
        })
        .from(quizAttempts)
        .where(and(
          eq(quizAttempts.quizId, attempt.quizId),
          eq(quizAttempts.userId, userId),
          eq(quizAttempts.organizationId, orgId),
        ));
      includeAnswers = mayRevealAnswers({
        resultVisibility: quiz.resultVisibility,
        mode:             quiz.mode,
        status:           quiz.status,
        maxAttempts:      quiz.maxAttempts,
        availableTo:      quiz.availableTo,
        completedCount:   Number(stats?.completed ?? 0),
        now:              new Date(),
      });
    }
    const questions = await loadAttemptQuestions(attemptId, orgId, includeAnswers);
    // "answers_pending": answers exist but stay hidden until the attempts are used up or the quiz closes (D-22).
    const resultVisibility =
      quiz.resultVisibility === "answers" && !includeAnswers ? "answers_pending" : quiz.resultVisibility;

    return {
      ok: true,
      data: {
        attemptId:          attempt.id,
        quizId:             attempt.quizId,
        quizTitle:          quiz.title,
        attemptNumber:      attempt.attemptNumber,
        startedAt:          attempt.startedAt,
        submittedAt:        attempt.submittedAt,
        score:              attempt.score,
        maxScore:           attempt.maxScore,
        percentage:         attempt.percentage,
        passed:             attempt.passed,
        status:             attempt.status,
        passThreshold:      quiz.passThreshold,
        resultVisibility,
        certificateEnabled: quiz.certificateEnabled,
        questions:          questions as AttemptResultQuestion[],
      },
    };
  } catch {
    return { ok: false, error: "Үр дүн татахад алдаа гарлаа." };
  }
}

// ── getMyComplianceQuizzes ─────────────────────────────────────
// Ажилтанд оногдсон бүх нийтлэгдсэн compliance тест (хугацаа хэтэрсэн эсэхээс үл
// хамааран). locked=true нь due_at хэтэрсэн ба тэнцээгүйг илэрхийлнэ.

export async function getMyComplianceQuizzes(): Promise<ActionResult<MyComplianceItem[]>> {
  allowWhileGated("quiz"); // AUTH-009: usable while gated
  try {
    await requireModule("quiz");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;
    const now     = new Date();

    // QUIZ-008 / Q-32: динамик аудитори + хувь хүний эцсийн хугацаа
    const mine = await getUserComplianceQuizzes(userId, orgId);
    if (mine.length === 0) return { ok: true, data: [] };
    const quizIds = mine.map((q) => q.id);
    const dueById = new Map(mine.map((q) => [q.id, q.dueAt]));

    const rows = await db
      .select()
      .from(quizzes)
      .where(and(inArray(quizzes.id, quizIds), eq(quizzes.organizationId, orgId)))
      .orderBy(desc(quizzes.complianceDueAt));

    if (rows.length === 0) return { ok: true, data: [] };

    const attempts = await db
      .select({
        quizId:     quizAttempts.quizId,
        id:         quizAttempts.id,
        status:     quizAttempts.status,
        percentage: quizAttempts.percentage,
        passed:     quizAttempts.passed,
      })
      .from(quizAttempts)
      .where(and(
        inArray(quizAttempts.quizId, quizIds),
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
      data: rows.map((q) => {
        const list       = byQuiz.get(q.id) ?? [];
        const done       = list.filter((a) => a.status !== "in_progress");
        const inProgress = list.find((a) => a.status === "in_progress");
        const anyPassed  = done.some((a) => a.passed);
        const dueAt      = dueById.get(q.id) ?? q.complianceDueAt;
        const overdue    = dueAt != null && now > dueAt;

        return {
          id:                  q.id,
          title:               q.title,
          description:         q.description,
          durationMinutes:     q.durationMinutes,
          passThreshold:       q.passThreshold,
          certificateEnabled:  q.certificateEnabled,
          complianceDueAt:     dueAt,
          attemptCount:        done.length,
          bestPercentage:      done.length > 0 ? Math.max(...done.map((a) => a.percentage)) : null,
          passed:              anyPassed,
          inProgressAttemptId: inProgress?.id ?? null,
          passedAttemptId:     done.find((a) => a.passed)?.id ?? null,
          locked:              overdue && !anyPassed,
        };
      }),
    };
  } catch {
    return { ok: false, error: "Заавал тест татахад алдаа гарлаа." };
  }
}

// ── loadAttemptQuestions — shared helper ───────────────────────

async function loadAttemptQuestions(
  attemptId: string,
  orgId: string,
  includeCorrect: boolean,
): Promise<AttemptQuestion[] | AttemptResultQuestion[]> {
  const rows = await db
    .select({
      attemptQuestionId: quizAttemptQuestions.id,
      questionId:        quizAttemptQuestions.questionId,
      selectedAnswerId:  quizAttemptQuestions.selectedAnswerId,
      isCorrect:         quizAttemptQuestions.isCorrect,
      pointsEarned:      quizAttemptQuestions.pointsEarned,
      correctAnswerSnap: quizAttemptQuestions.correctAnswerId,
      sortOrder:         quizAttemptQuestions.sortOrder,
      questionText:      quizQuestions.text,
      questionImageUrl:  quizQuestions.imageUrl,
      explanation:       quizQuestions.explanation,
    })
    .from(quizAttemptQuestions)
    .innerJoin(quizQuestions, eq(quizAttemptQuestions.questionId, quizQuestions.id))
    .where(eq(quizAttemptQuestions.attemptId, attemptId))
    .orderBy(asc(quizAttemptQuestions.sortOrder));

  if (rows.length === 0) return [];

  const qIds = rows.map((r) => r.questionId);
  const answers = await db
    .select({
      id:         quizAnswers.id,
      questionId: quizAnswers.questionId,
      text:       quizAnswers.text,
      imageUrl:   quizAnswers.imageUrl,
      isCorrect:  quizAnswers.isCorrect,
      sortOrder:  quizAnswers.sortOrder,
    })
    .from(quizAnswers)
    .where(and(
      inArray(quizAnswers.questionId, qIds),
      eq(quizAnswers.organizationId, orgId),
    ))
    .orderBy(asc(quizAnswers.sortOrder));

  const answersByQ = new Map<string, typeof answers>();
  for (const a of answers) {
    if (!answersByQ.has(a.questionId)) answersByQ.set(a.questionId, []);
    answersByQ.get(a.questionId)!.push(a);
  }

  return rows.map((r) => {
    const qAnswers = answersByQ.get(r.questionId) ?? [];
    const correctAnswerId = includeCorrect
      // QUIZ-005: илгээх үеийн snapshot (NULL бол 4.7-оос өмнөх оролдлого → одоогийн)
      ? (r.correctAnswerSnap ?? qAnswers.find((a) => a.isCorrect)?.id ?? null)
      : null;

    const base: AttemptQuestion = {
      attemptQuestionId: r.attemptQuestionId,
      questionId:        r.questionId,
      questionText:      r.questionText,
      questionImageUrl:  r.questionImageUrl,
      // explanation only on result with answers enabled
      explanation:       includeCorrect ? r.explanation : null,
      sortOrder:         r.sortOrder,
      selectedAnswerId:  r.selectedAnswerId,
      answers:           qAnswers.map((a) => ({
        id:       a.id,
        text:     a.text,
        imageUrl: a.imageUrl,
        sortOrder: a.sortOrder,
        // isCorrect: intentionally omitted always (never sent to client during active attempt)
      })),
    };

    if (includeCorrect) {
      return {
        ...base,
        isCorrect:       r.isCorrect,
        pointsEarned:    r.pointsEarned,
        correctAnswerId,
      } as AttemptResultQuestion;
    }

    return base;
  });
}
