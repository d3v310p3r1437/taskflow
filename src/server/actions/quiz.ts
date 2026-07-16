"use server";

import { revalidatePath } from "next/cache";
import { eq, and, desc, asc, sql, inArray, count } from "drizzle-orm";
import { db } from "@/db";
import {
  quizzes, quizComposition, quizTargets, quizAttempts,
  quizCategories, quizQuestions, liveSessions,
  QUIZ_AUDIENCE_TYPE,
  type QuizAudienceType,
} from "@/db/schema/quiz";
import { users, userOrgUnits } from "@/db/schema/users";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  quizFormSchema,
  type QuizFormInput,
  type QuizCompositionRowInput,
} from "@/lib/validators/quiz";

// ── Public types ───────────────────────────────────────────────

export type QuizListItem = {
  id: string;
  title: string;
  description: string | null;
  audienceType: QuizAudienceType;
  availableFrom: Date;
  availableTo: Date;
  durationMinutes: number;
  passThreshold: number;
  maxAttempts: number;
  resultVisibility: string;
  certificateEnabled: boolean;
  mode: string;
  status: string;
  createdAt: Date;
  attemptCount: number;
  participantCount: number;
  activeSessionId: string | null;
};

export type QuizDetail = QuizListItem & {
  compositions: {
    id: string;
    categoryId: string;
    categoryName: string;
    difficulty: string;
    questionCount: number;
  }[];
  targetCount: number;
};

export type CompositionFeasibility = {
  categoryId: string;
  categoryName: string;
  difficulty: string;
  requested: number;
  available: number;
  ok: boolean;
};

// ── Targeting resolution helper ────────────────────────────────

async function resolveTargetUserIds(
  orgId: string,
  audienceType: QuizAudienceType,
  targetIds: string[],
): Promise<string[]> {
  if (audienceType === "all") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));
    return rows.map((r) => r.id);
  }

  if (audienceType === "users") {
    if (targetIds.length === 0) return [];
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        inArray(users.id, targetIds),
      ));
    return rows.map((r) => r.id);
  }

  if (audienceType === "units") {
    if (targetIds.length === 0) return [];
    const rows = await db
      .selectDistinct({ userId: userOrgUnits.userId })
      .from(userOrgUnits)
      .innerJoin(users, eq(userOrgUnits.userId, users.id))
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        inArray(userOrgUnits.orgUnitId, targetIds),
      ));
    return rows.map((r) => r.userId);
  }

  // positions
  if (targetIds.length === 0) return [];
  const rows = await db
    .selectDistinct({ userId: userOrgUnits.userId })
    .from(userOrgUnits)
    .innerJoin(users, eq(userOrgUnits.userId, users.id))
    .where(and(
      eq(users.organizationId, orgId),
      eq(users.isActive, true),
      inArray(userOrgUnits.positionId, targetIds),
    ));
  return rows.map((r) => r.userId);
}

// ── Check composition feasibility ─────────────────────────────

export async function checkCompositionFeasibility(
  compositions: QuizCompositionRowInput[],
): Promise<ActionResult<CompositionFeasibility[]>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();
    if (compositions.length === 0) return { ok: true, data: [] };

    const catIds = [...new Set(compositions.map((c) => c.categoryId))];
    const rows = await db
      .select({
        categoryId:   quizQuestions.categoryId,
        categoryName: quizCategories.name,
        difficulty:   quizQuestions.difficulty,
        cnt:          sql<number>`cast(count(*) as integer)`.as("cnt"),
      })
      .from(quizQuestions)
      .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
      .where(and(
        eq(quizQuestions.organizationId, orgId),
        eq(quizQuestions.isActive, true),
        inArray(quizQuestions.categoryId, catIds),
      ))
      .groupBy(quizQuestions.categoryId, quizCategories.name, quizQuestions.difficulty);

    const statMap = new Map<string, { categoryName: string; counts: Record<string, number> }>();
    for (const r of rows) {
      if (!statMap.has(r.categoryId)) statMap.set(r.categoryId, { categoryName: r.categoryName, counts: {} });
      statMap.get(r.categoryId)!.counts[r.difficulty] = Number(r.cnt);
    }

    const catNames = await (async () => {
      const missing = catIds.filter((id) => !statMap.has(id));
      if (missing.length === 0) return new Map<string, string>();
      const cats = await db
        .select({ id: quizCategories.id, name: quizCategories.name })
        .from(quizCategories)
        .where(inArray(quizCategories.id, missing));
      return new Map(cats.map((c) => [c.id, c.name]));
    })();

    return {
      ok: true,
      data: compositions.map((c) => {
        const stat = statMap.get(c.categoryId);
        const available = stat?.counts[c.difficulty] ?? 0;
        const categoryName = stat?.categoryName ?? catNames.get(c.categoryId) ?? c.categoryId;
        return {
          categoryId:   c.categoryId,
          categoryName,
          difficulty:   c.difficulty,
          requested:    c.questionCount,
          available,
          ok:           available >= c.questionCount,
        };
      }),
    };
  } catch {
    return { ok: false, error: "Найрлага шалгахад алдаа гарлаа." };
  }
}

// ── createQuiz ─────────────────────────────────────────────────

export async function createQuiz(input: QuizFormInput): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId   = await getSessionOrgId();
    const parsed  = quizFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const d = parsed.data;

    // Resolve targeting snapshot
    const userIds = await resolveTargetUserIds(orgId, d.audienceType, d.targetIds);

    const quizId = await db.transaction(async (tx) => {
      const isLive = d.mode === "live";

      const [q] = await tx
        .insert(quizzes)
        .values({
          organizationId:     orgId,
          title:              d.title,
          description:        d.description || null,
          audienceType:       d.audienceType,
          availableFrom:      isLive ? new Date() : new Date(d.availableFrom),
          availableTo:        isLive ? new Date("2099-12-31") : new Date(d.availableTo),
          durationMinutes:    isLive ? 0 : d.durationMinutes,
          passThreshold:      d.passThreshold,
          maxAttempts:        d.maxAttempts,
          resultVisibility:   d.resultVisibility,
          certificateEnabled: d.certificateEnabled,
          mode:               d.mode,
          liveStartType:      d.liveStartType,
          liveScheduledAt:    d.liveScheduledAt ? new Date(d.liveScheduledAt) : null,
          status:             "draft",
          createdBy:          session.user.id,
        })
        .returning({ id: quizzes.id });

      if (!isLive && d.compositions.length > 0) {
        await tx.insert(quizComposition).values(
          d.compositions.map((c) => ({
            quizId:         q.id,
            organizationId: orgId,
            categoryId:     c.categoryId,
            difficulty:     c.difficulty,
            questionCount:  c.questionCount,
          })),
        );
      }

      if (userIds.length > 0) {
        await tx.insert(quizTargets).values(
          userIds.map((uid) => ({
            quizId:         q.id,
            organizationId: orgId,
            userId:         uid,
          })),
        ).onConflictDoNothing();
      }

      return q.id;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz.created",
      targetType:     "quiz",
      targetId:       quizId,
      targetLabel:    d.title,
      summary:        `"${d.title}" тест үүслээ. ${userIds.length} ажилтанд хуваарилагдлаа.`,
    });

    revalidatePath("/quiz/manage");
    return { ok: true, data: { id: quizId } };
  } catch {
    return { ok: false, error: "Тест үүсгэхэд алдаа гарлаа." };
  }
}

// ── getQuizForEdit ─────────────────────────────────────────────

export type QuizEditData = {
  id: string;
  title: string;
  description: string;
  audienceType: QuizAudienceType;
  targetIds: string[];
  availableFrom: string;   // "yyyy-MM-ddTHH:mm" (datetime-local)
  availableTo: string;
  durationMinutes: number;
  passThreshold: number;
  maxAttempts: number;
  resultVisibility: "answers" | "score_only";
  certificateEnabled: boolean;
  mode: "standard" | "live";
  liveStartType: "manual" | "scheduled";
  liveScheduledAt: string;
  compositions: QuizCompositionRowInput[];
};

// Local time "yyyy-MM-ddTHH:mm" for <input type="datetime-local">
function toDatetimeLocal(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export async function getQuizForEdit(id: string): Promise<ActionResult<QuizEditData>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const [quiz] = await db
      .select()
      .from(quizzes)
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)))
      .limit(1);
    if (!quiz) return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.status !== "draft") return { ok: false, error: "Зөвхөн ноорог тестийг засах боломжтой." };

    const [compRows, targetRows] = await Promise.all([
      db
        .select({
          categoryId:    quizComposition.categoryId,
          difficulty:    quizComposition.difficulty,
          questionCount: quizComposition.questionCount,
        })
        .from(quizComposition)
        .where(eq(quizComposition.quizId, id)),
      db
        .select({ userId: quizTargets.userId })
        .from(quizTargets)
        .where(eq(quizTargets.quizId, id)),
    ]);

    const isLive = quiz.mode === "live";

    return {
      ok: true,
      data: {
        id:                 quiz.id,
        title:              quiz.title,
        description:        quiz.description ?? "",
        audienceType:       quiz.audienceType as QuizAudienceType,
        // Only "users" audience is exactly reconstructable from the snapshot.
        targetIds:          quiz.audienceType === "users" ? targetRows.map((t) => t.userId) : [],
        availableFrom:      isLive ? "" : toDatetimeLocal(quiz.availableFrom),
        availableTo:        isLive ? "" : toDatetimeLocal(quiz.availableTo),
        durationMinutes:    isLive ? 30 : quiz.durationMinutes,
        passThreshold:      quiz.passThreshold,
        maxAttempts:        quiz.maxAttempts,
        resultVisibility:   quiz.resultVisibility as "answers" | "score_only",
        certificateEnabled: quiz.certificateEnabled,
        mode:               quiz.mode as "standard" | "live",
        liveStartType:      quiz.liveStartType as "manual" | "scheduled",
        liveScheduledAt:    quiz.liveScheduledAt ? toDatetimeLocal(quiz.liveScheduledAt) : "",
        compositions:       compRows.map((c) => ({
          categoryId:    c.categoryId,
          difficulty:    c.difficulty as QuizCompositionRowInput["difficulty"],
          questionCount: c.questionCount,
        })),
      },
    };
  } catch {
    return { ok: false, error: "Тест татахад алдаа гарлаа." };
  }
}

// ── updateQuiz (draft only) ────────────────────────────────────

export async function updateQuiz(id: string, input: QuizFormInput): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId   = await getSessionOrgId();

    const [quiz] = await db
      .select({ id: quizzes.id, status: quizzes.status })
      .from(quizzes)
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)))
      .limit(1);
    if (!quiz) return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.status !== "draft") return { ok: false, error: "Зөвхөн ноорог тестийг засах боломжтой." };

    const parsed = quizFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const d = parsed.data;
    const userIds = await resolveTargetUserIds(orgId, d.audienceType, d.targetIds);

    await db.transaction(async (tx) => {
      const isLive = d.mode === "live";

      await tx
        .update(quizzes)
        .set({
          title:              d.title,
          description:        d.description || null,
          audienceType:       d.audienceType,
          availableFrom:      isLive ? new Date() : new Date(d.availableFrom),
          availableTo:        isLive ? new Date("2099-12-31") : new Date(d.availableTo),
          durationMinutes:    isLive ? 0 : d.durationMinutes,
          passThreshold:      d.passThreshold,
          maxAttempts:        d.maxAttempts,
          resultVisibility:   d.resultVisibility,
          certificateEnabled: d.certificateEnabled,
          mode:               d.mode,
          liveStartType:      d.liveStartType,
          liveScheduledAt:    d.liveScheduledAt ? new Date(d.liveScheduledAt) : null,
          updatedAt:          new Date(),
        })
        .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)));

      // Replace compositions (standard only)
      await tx.delete(quizComposition).where(eq(quizComposition.quizId, id));
      if (!isLive && d.compositions.length > 0) {
        await tx.insert(quizComposition).values(
          d.compositions.map((c) => ({
            quizId:         id,
            organizationId: orgId,
            categoryId:     c.categoryId,
            difficulty:     c.difficulty,
            questionCount:  c.questionCount,
          })),
        );
      }

      // Replace targeting snapshot
      await tx.delete(quizTargets).where(eq(quizTargets.quizId, id));
      if (userIds.length > 0) {
        await tx.insert(quizTargets).values(
          userIds.map((uid) => ({ quizId: id, organizationId: orgId, userId: uid })),
        ).onConflictDoNothing();
      }
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz.updated",
      targetType:     "quiz",
      targetId:       id,
      targetLabel:    d.title,
      summary:        `"${d.title}" ноорог тест засварлагдлаа.`,
    });

    revalidatePath("/quiz/manage");
    revalidatePath(`/quiz/manage/${id}`);
    return { ok: true, data: { id } };
  } catch {
    return { ok: false, error: "Тест засварлахад алдаа гарлаа." };
  }
}

// ── publishQuiz ────────────────────────────────────────────────

export async function publishQuiz(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId   = await getSessionOrgId();

    const [quiz] = await db
      .select({ id: quizzes.id, title: quizzes.title, status: quizzes.status })
      .from(quizzes)
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)))
      .limit(1);
    if (!quiz) return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.status !== "draft") return { ok: false, error: "Зөвхөн ноорог тестийг нийтлэх боломжтой." };

    await db
      .update(quizzes)
      .set({ status: "published", updatedAt: new Date() })
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz.published",
      targetType:     "quiz",
      targetId:       id,
      targetLabel:    quiz.title,
      summary:        `"${quiz.title}" тест нийтлэгдлээ.`,
    });

    revalidatePath("/quiz/manage");
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Тест нийтлэхэд алдаа гарлаа." };
  }
}

// ── closeQuiz ──────────────────────────────────────────────────

export async function closeQuiz(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId   = await getSessionOrgId();

    const [quiz] = await db
      .select({ id: quizzes.id, title: quizzes.title, status: quizzes.status })
      .from(quizzes)
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)))
      .limit(1);
    if (!quiz) return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.status === "closed") return { ok: false, error: "Тест аль хэдийн хаагдсан байна." };

    await db
      .update(quizzes)
      .set({ status: "closed", updatedAt: new Date() })
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz.closed",
      targetType:     "quiz",
      targetId:       id,
      targetLabel:    quiz.title,
      summary:        `"${quiz.title}" тест хаагдлаа.`,
    });

    revalidatePath("/quiz/manage");
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Тест хаахад алдаа гарлаа." };
  }
}

// ── deleteQuizDraft ────────────────────────────────────────────

export async function deleteQuizDraft(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId   = await getSessionOrgId();

    const [quiz] = await db
      .select({ id: quizzes.id, title: quizzes.title, status: quizzes.status })
      .from(quizzes)
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)))
      .limit(1);
    if (!quiz) return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.status !== "draft") return { ok: false, error: "Зөвхөн ноорог тестийг устгах боломжтой." };

    await db.delete(quizzes).where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz.deleted",
      targetType:     "quiz",
      targetId:       id,
      targetLabel:    quiz.title,
      summary:        `"${quiz.title}" ноорог тест устгагдлаа.`,
    });

    revalidatePath("/quiz/manage");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Тест устгахад алдаа гарлаа." };
  }
}

// ── getQuizzes ─────────────────────────────────────────────────

export async function getQuizzes(): Promise<ActionResult<QuizListItem[]>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select({
        id:                 quizzes.id,
        title:              quizzes.title,
        description:        quizzes.description,
        audienceType:       quizzes.audienceType,
        availableFrom:      quizzes.availableFrom,
        availableTo:        quizzes.availableTo,
        durationMinutes:    quizzes.durationMinutes,
        passThreshold:      quizzes.passThreshold,
        maxAttempts:        quizzes.maxAttempts,
        resultVisibility:   quizzes.resultVisibility,
        certificateEnabled: quizzes.certificateEnabled,
        mode:               quizzes.mode,
        status:             quizzes.status,
        createdAt:          quizzes.createdAt,
      })
      .from(quizzes)
      .where(eq(quizzes.organizationId, orgId))
      .orderBy(desc(quizzes.createdAt));

    if (rows.length === 0) return { ok: true, data: [] };

    const quizIds = rows.map((r) => r.id);
    const [stats, activeSessions] = await Promise.all([
      db
        .select({
          quizId:           quizAttempts.quizId,
          attemptCount:     sql<number>`cast(count(*) as integer)`.as("attempt_count"),
          participantCount: sql<number>`cast(count(distinct ${quizAttempts.userId}) as integer)`.as("participant_count"),
        })
        .from(quizAttempts)
        .where(and(inArray(quizAttempts.quizId, quizIds), eq(quizAttempts.organizationId, orgId)))
        .groupBy(quizAttempts.quizId),
      db
        .select({ id: liveSessions.id, quizId: liveSessions.quizId })
        .from(liveSessions)
        .where(and(
          inArray(liveSessions.quizId, quizIds),
          inArray(liveSessions.status, ["lobby", "active", "question_result"]),
        )),
    ]);

    const statMap    = new Map(stats.map((s) => [s.quizId, s]));
    const sessionMap = new Map(activeSessions.map((s) => [s.quizId, s.id]));

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        audienceType:     r.audienceType as QuizAudienceType,
        attemptCount:     statMap.get(r.id)?.attemptCount ?? 0,
        participantCount: statMap.get(r.id)?.participantCount ?? 0,
        activeSessionId:  sessionMap.get(r.id) ?? null,
      })),
    };
  } catch {
    return { ok: false, error: "Тестүүд татахад алдаа гарлаа." };
  }
}

// ── getQuizDetail ──────────────────────────────────────────────

export async function getQuizDetail(id: string): Promise<ActionResult<QuizDetail>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const [quiz] = await db
      .select()
      .from(quizzes)
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)))
      .limit(1);
    if (!quiz) return { ok: false, error: "Тест олдсонгүй." };

    const [compRows, [targetRow], [statRow], [activeSession]] = await Promise.all([
      db
        .select({
          id:           quizComposition.id,
          categoryId:   quizComposition.categoryId,
          categoryName: quizCategories.name,
          difficulty:   quizComposition.difficulty,
          questionCount: quizComposition.questionCount,
        })
        .from(quizComposition)
        .innerJoin(quizCategories, eq(quizComposition.categoryId, quizCategories.id))
        .where(eq(quizComposition.quizId, id))
        .orderBy(asc(quizComposition.categoryId), asc(quizComposition.difficulty)),
      db
        .select({ cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
        .from(quizTargets)
        .where(eq(quizTargets.quizId, id)),
      db
        .select({
          attemptCount:     sql<number>`cast(count(*) as integer)`.as("attempt_count"),
          participantCount: sql<number>`cast(count(distinct ${quizAttempts.userId}) as integer)`.as("participant_count"),
        })
        .from(quizAttempts)
        .where(and(eq(quizAttempts.quizId, id), eq(quizAttempts.organizationId, orgId))),
      db
        .select({ id: liveSessions.id })
        .from(liveSessions)
        .where(and(
          eq(liveSessions.quizId, id),
          inArray(liveSessions.status, ["lobby", "active", "question_result"]),
        ))
        .limit(1),
    ]);

    return {
      ok: true,
      data: {
        id:                 quiz.id,
        title:              quiz.title,
        description:        quiz.description,
        audienceType:       quiz.audienceType as QuizAudienceType,
        availableFrom:      quiz.availableFrom,
        availableTo:        quiz.availableTo,
        durationMinutes:    quiz.durationMinutes,
        passThreshold:      quiz.passThreshold,
        maxAttempts:        quiz.maxAttempts,
        resultVisibility:   quiz.resultVisibility,
        certificateEnabled: quiz.certificateEnabled,
        mode:               quiz.mode,
        status:             quiz.status,
        createdAt:          quiz.createdAt,
        attemptCount:       statRow?.attemptCount ?? 0,
        participantCount:   statRow?.participantCount ?? 0,
        activeSessionId:    activeSession?.id ?? null,
        targetCount:        targetRow?.cnt ?? 0,
        compositions:       compRows,
      },
    };
  } catch {
    return { ok: false, error: "Тест татахад алдаа гарлаа." };
  }
}

// ── getQuestionsForLivePicker ──────────────────────────────────

export type LivePickerQuestion = {
  id: string;
  text: string;
  categoryId: string;
  categoryName: string;
  difficulty: string;
  answerCount: number;
};

export async function getQuestionsForLivePicker(): Promise<ActionResult<LivePickerQuestion[]>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select({
        id:           quizQuestions.id,
        text:         quizQuestions.text,
        categoryId:   quizQuestions.categoryId,
        categoryName: quizCategories.name,
        difficulty:   quizQuestions.difficulty,
      })
      .from(quizQuestions)
      .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
      .where(and(eq(quizQuestions.organizationId, orgId), eq(quizQuestions.isActive, true)))
      .orderBy(asc(quizCategories.name), asc(quizQuestions.difficulty), asc(quizQuestions.text));

    return {
      ok: true,
      data: rows.map((r) => ({ ...r, answerCount: 0 })),
    };
  } catch {
    return { ok: false, error: "Асуулт татахад алдаа гарлаа." };
  }
}

// ── getOrgUnitsForQuiz / getOrgPositionsForQuiz / getOrgUsersForQuiz ──

export type QuizTargetOption = { id: string; label: string };

export async function getTargetOptions(): Promise<ActionResult<{
  units:     QuizTargetOption[];
  positions: QuizTargetOption[];
  users:     QuizTargetOption[];
}>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const { orgUnits, positions } = await import("@/db/schema/organizations");

    const [unitRows, posRows, userRows] = await Promise.all([
      db
        .select({ id: orgUnits.id, label: orgUnits.name })
        .from(orgUnits)
        .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
        .orderBy(asc(orgUnits.name)),
      db
        .select({ id: positions.id, label: positions.name })
        .from(positions)
        .where(eq(positions.organizationId, orgId))
        .orderBy(asc(positions.name)),
      db
        .select({
          id:    users.id,
          label: sql<string>`concat(${users.lastName}, ' ', ${users.firstName})`.as("label"),
        })
        .from(users)
        .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
        .orderBy(asc(users.lastName), asc(users.firstName)),
    ]);

    return { ok: true, data: { units: unitRows, positions: posRows, users: userRows } };
  } catch {
    return { ok: false, error: "Өгөгдөл татахад алдаа гарлаа." };
  }
}
