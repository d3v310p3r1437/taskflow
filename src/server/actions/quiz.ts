"use server";

import { revalidatePath } from "next/cache";
import { eq, and, desc, asc, sql, inArray, count } from "drizzle-orm";
import { db } from "@/db";
import {
  quizzes, quizComposition, quizTargets, quizAttempts,
  quizCategories, quizQuestions, liveSessions, liveParticipants,
  QUIZ_AUDIENCE_TYPE,
  type QuizAudienceType,
  type QuizAudienceSelection,
} from "@/db/schema/quiz";
import { users, userOrgUnits } from "@/db/schema/users";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { getQuizAudienceUserIds } from "@/lib/quiz/audience";
import { getCompositionShortfalls } from "@/lib/quiz/feasibility";
import { DEFAULT_COMPLIANCE_GRACE_DAYS } from "@/lib/quiz/compliance-audience";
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
  attemptCount: number;         // standard: quiz_attempts count
  participantCount: number;     // standard: distinct users in quiz_attempts
  activeSessionId: string | null;   // live: currently joinable session (lobby/active/question_result)
  // live-only display fields (from the latest session, incl. finished)
  liveSessionStatus: string | null;
  liveParticipantCount: number;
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
  // live-only settings
  liveStartType: string;
  liveScheduledAt: Date | null;
  // compliance-only setting
  complianceDueAt: Date | null;
  // Mode-specific statistics (exactly one is non-null)
  standardStats: {
    completedCount: number;   // submitted + expired attempts
    avgPercentage: number;    // avg % across completed attempts
    passRate: number;         // % of completed attempts that passed
  } | null;
  liveStats: {
    sessionCount: number;       // sessions ever created
    participantCount: number;   // distinct users across all sessions
    avgScore: number;           // avg total_score across participants
    maxScore: number;           // highest total_score
  } | null;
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

function audienceSelectionOf(audienceType: QuizAudienceType, targetIds: string[]): QuizAudienceSelection | null {
  if (audienceType === "all") return null;
  return {
    unitIds:     audienceType === "units" ? targetIds : [],
    positionIds: audienceType === "positions" ? targetIds : [],
    userIds:     audienceType === "users" ? targetIds : [],
  };
}

function selectionTargetIds(audienceType: string, s: QuizAudienceSelection): string[] {
  return audienceType === "units" ? s.unitIds : audienceType === "positions" ? s.positionIds : audienceType === "users" ? s.userIds : [];
}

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
      const isLive       = d.mode === "live";
      const isCompliance = d.mode === "compliance";
      // Live болон compliance нь "үргэлж нээлттэй" sentinel цонх ашиглана — тэнцтэл
      // (compliance) тест өгөх боломж due_at хэтэрсэн ч нээлттэй байх ёстой.
      const openWindow = isLive || isCompliance;

      const [q] = await tx
        .insert(quizzes)
        .values({
          organizationId:     orgId,
          title:              d.title,
          description:        d.description || null,
          audienceType:       d.audienceType,
          availableFrom:      openWindow ? new Date() : new Date(d.availableFrom),
          availableTo:        openWindow ? new Date("2099-12-31") : new Date(d.availableTo),
          durationMinutes:    isLive ? 0 : d.durationMinutes,
          passThreshold:      d.passThreshold,
          maxAttempts:        d.maxAttempts,
          resultVisibility:   d.resultVisibility,
          certificateEnabled: d.certificateEnabled,
          mode:               d.mode,
          liveStartType:      d.liveStartType,
          liveScheduledAt:    d.liveScheduledAt ? new Date(d.liveScheduledAt) : null,
          complianceDueAt:    isCompliance && d.complianceDueAt ? new Date(d.complianceDueAt) : null,
          // QUIZ-008: түүхий сонголт (динамик аудитори) + шинэ ажилтны хоног — зөвхөн заавал тестэд
          audienceSelection:  isCompliance ? audienceSelectionOf(d.audienceType, d.targetIds) : null,
          complianceGraceDays: isCompliance ? (d.complianceGraceDays ?? DEFAULT_COMPLIANCE_GRACE_DAYS) : null,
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
  mode: "standard" | "live" | "practice" | "compliance";
  liveStartType: "manual" | "scheduled";
  liveScheduledAt: string;
  complianceDueAt: string;
  complianceGraceDays: number;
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

    const isLive       = quiz.mode === "live";
    const isPractice   = quiz.mode === "practice";
    const isCompliance = quiz.mode === "compliance";
    // Практис "үргэлж нээлттэй" бол availableTo нь 2099 sentinel — интервалгүй гэж үзнэ.
    const practiceUnlimited = isPractice && quiz.availableTo.getFullYear() >= 2099;
    const hideWindow = isLive || isCompliance || practiceUnlimited;

    return {
      ok: true,
      data: {
        id:                 quiz.id,
        title:              quiz.title,
        description:        quiz.description ?? "",
        audienceType:       quiz.audienceType as QuizAudienceType,
        // Raw selection (QUIZ-008, compliance) is exact; otherwise only "users" is reconstructable from the snapshot.
        targetIds:          quiz.audienceSelection ? selectionTargetIds(quiz.audienceType, quiz.audienceSelection)
          : quiz.audienceType === "users" ? targetRows.map((t) => t.userId) : [],
        availableFrom:      hideWindow ? "" : toDatetimeLocal(quiz.availableFrom),
        availableTo:        hideWindow ? "" : toDatetimeLocal(quiz.availableTo),
        durationMinutes:    isLive || isPractice ? 30 : quiz.durationMinutes,
        passThreshold:      quiz.passThreshold,
        maxAttempts:        quiz.maxAttempts,
        resultVisibility:   quiz.resultVisibility as "answers" | "score_only",
        certificateEnabled: quiz.certificateEnabled,
        mode:               quiz.mode as "standard" | "live" | "practice" | "compliance",
        liveStartType:      quiz.liveStartType as "manual" | "scheduled",
        liveScheduledAt:    quiz.liveScheduledAt ? toDatetimeLocal(quiz.liveScheduledAt) : "",
        complianceDueAt:    quiz.complianceDueAt ? toDatetimeLocal(quiz.complianceDueAt) : "",
        complianceGraceDays: quiz.complianceGraceDays ?? DEFAULT_COMPLIANCE_GRACE_DAYS,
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
      const isLive       = d.mode === "live";
      const isCompliance = d.mode === "compliance";
      const openWindow   = isLive || isCompliance;

      await tx
        .update(quizzes)
        .set({
          title:              d.title,
          description:        d.description || null,
          audienceType:       d.audienceType,
          availableFrom:      openWindow ? new Date() : new Date(d.availableFrom),
          availableTo:        openWindow ? new Date("2099-12-31") : new Date(d.availableTo),
          durationMinutes:    isLive ? 0 : d.durationMinutes,
          passThreshold:      d.passThreshold,
          maxAttempts:        d.maxAttempts,
          resultVisibility:   d.resultVisibility,
          certificateEnabled: d.certificateEnabled,
          mode:               d.mode,
          liveStartType:      d.liveStartType,
          liveScheduledAt:    d.liveScheduledAt ? new Date(d.liveScheduledAt) : null,
          complianceDueAt:    isCompliance && d.complianceDueAt ? new Date(d.complianceDueAt) : null,
          // QUIZ-008: түүхий сонголт (динамик аудитори) + шинэ ажилтны хоног — зөвхөн заавал тестэд
          audienceSelection:  isCompliance ? audienceSelectionOf(d.audienceType, d.targetIds) : null,
          complianceGraceDays: isCompliance ? (d.complianceGraceDays ?? DEFAULT_COMPLIANCE_GRACE_DAYS) : null,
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
      .select({ id: quizzes.id, title: quizzes.title, status: quizzes.status, mode: quizzes.mode, audienceType: quizzes.audienceType })
      .from(quizzes)
      .where(and(eq(quizzes.id, id), eq(quizzes.organizationId, orgId)))
      .limit(1);
    if (!quiz) return { ok: false, error: "Тест олдсонгүй." };
    if (quiz.status !== "draft") return { ok: false, error: "Зөвхөн ноорог тестийг нийтлэх боломжтой." };

    // Compliance (заавал) тест нийтлэхээс өмнө — тэнцэх боломжгүй тест нь ажилтныг
    // мөнхийн түгжинэ (startAttempt "noqs" буцаана). Найрлага байгаа ба уг найрлагад
    // тохирох идэвхтэй асуулт байгаа эсэхийг заавал шалгана.
    if (quiz.mode === "compliance") {
      const comps = await db
        .select({ categoryId: quizComposition.categoryId, difficulty: quizComposition.difficulty })
        .from(quizComposition)
        .where(eq(quizComposition.quizId, id));
      if (comps.length === 0) {
        return { ok: false, error: "Заавал тест нийтлэхийн өмнө асуултын найрлага тодорхойлно уу." };
      }
      const catIds = [...new Set(comps.map((c) => c.categoryId))];
      const availRows = await db
        .select({
          categoryId: quizQuestions.categoryId,
          difficulty: quizQuestions.difficulty,
          cnt:        sql<number>`cast(count(*) as integer)`.as("cnt"),
        })
        .from(quizQuestions)
        .where(and(
          eq(quizQuestions.organizationId, orgId),
          eq(quizQuestions.isActive, true),
          inArray(quizQuestions.categoryId, catIds),
        ))
        .groupBy(quizQuestions.categoryId, quizQuestions.difficulty);
      const availMap = new Map(availRows.map((r) => [`${r.categoryId}:${r.difficulty}`, Number(r.cnt)]));
      const totalAvailable = comps.reduce((sum, c) => sum + (availMap.get(`${c.categoryId}:${c.difficulty}`) ?? 0), 0);
      if (totalAvailable === 0) {
        return { ok: false, error: "Заавал тестийн найрлагад тохирох идэвхтэй асуулт алга. Асуулт нэмээгүй тест нийтлэвэл ажилтан тэнцэх боломжгүй болно." };
      }
    }
    // QUIZ-009: найрлага бүрт хангалттай идэвхтэй асуулт байх ёстой (дутвал оролдлого эхлэхгүй).
    if (quiz.mode === "standard" || quiz.mode === "compliance") {
      const short = await getCompositionShortfalls(orgId, id);
      if (short.length > 0) {
        return { ok: false, error: `Найрлагад идэвхтэй асуулт хүрэлцэхгүй байна (${short.map((s) => `${s.have}/${s.need}`).join(", ")}). Асуулт нэмэх эсвэл найрлагыг багасгана уу.` };
      }
    }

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

    // Хамрагдах ажилтнуудад мэдэгдэнэ (fire-and-forget). "all" audience динамик —
    // тест нийтэлсний дараа бүртгэгдсэн шинэ ажилтан ч энэ мэдэгдлийг авахгүй ч,
    // /quiz жагсаалтад динамикаар харагдана.
    void (async () => {
      const audience = await getQuizAudienceUserIds(orgId, id, quiz.audienceType);
      const isLive = quiz.mode === "live";
      await Promise.all(
        audience.map((uid) =>
          notify({
            organizationId: orgId,
            userId:         uid,
            actorId:        session.user.id,
            type:           isLive ? "quiz_live" : "quiz",
            title:          isLive ? "Шинэ уралдаан" : "Шинэ тест",
            body:           `"${quiz.title}" ${isLive ? "уралдаан" : "тест"} нийтлэгдлээ.`,
            link:           "/quiz",
          }),
        ),
      );
    })();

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
    const [stats, allSessions] = await Promise.all([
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
        .select({ id: liveSessions.id, quizId: liveSessions.quizId, status: liveSessions.status })
        .from(liveSessions)
        .where(and(
          inArray(liveSessions.quizId, quizIds),
          eq(liveSessions.organizationId, orgId),
        ))
        .orderBy(desc(liveSessions.createdAt)),
    ]);

    // Latest session per quiz (any status) + currently-active session per quiz
    const latestSessionMap = new Map<string, { id: string; status: string }>();
    const activeSessionMap = new Map<string, string>();
    for (const s of allSessions) {
      if (!latestSessionMap.has(s.quizId)) latestSessionMap.set(s.quizId, { id: s.id, status: s.status });
      if (!activeSessionMap.has(s.quizId) && ["lobby", "active", "question_result"].includes(s.status)) {
        activeSessionMap.set(s.quizId, s.id);
      }
    }

    // Participant counts for the latest sessions
    const latestSessionIds = [...latestSessionMap.values()].map((s) => s.id);
    const liveParticipantCounts = latestSessionIds.length
      ? await db
          .select({ sessionId: liveParticipants.sessionId, cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
          .from(liveParticipants)
          .where(and(inArray(liveParticipants.sessionId, latestSessionIds), eq(liveParticipants.organizationId, orgId)))
          .groupBy(liveParticipants.sessionId)
      : [];
    const liveParticipantMap = new Map(liveParticipantCounts.map((r) => [r.sessionId, r.cnt]));

    const statMap = new Map(stats.map((s) => [s.quizId, s]));

    return {
      ok: true,
      data: rows.map((r) => {
        const latest = latestSessionMap.get(r.id);
        return {
          ...r,
          audienceType:         r.audienceType as QuizAudienceType,
          attemptCount:         statMap.get(r.id)?.attemptCount ?? 0,
          participantCount:     statMap.get(r.id)?.participantCount ?? 0,
          activeSessionId:      activeSessionMap.get(r.id) ?? null,
          liveSessionStatus:    latest?.status ?? null,
          liveParticipantCount: latest ? (liveParticipantMap.get(latest.id) ?? 0) : 0,
        };
      }),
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

    const [compRows, [targetRow], [statRow], quizSessions] = await Promise.all([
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
          completedCount:   sql<number>`cast(count(*) filter (where ${quizAttempts.status} in ('submitted','expired')) as integer)`.as("completed_count"),
          passedCount:      sql<number>`cast(count(*) filter (where ${quizAttempts.passed}) as integer)`.as("passed_count"),
          avgPercentage:    sql<number>`cast(coalesce(round(avg(${quizAttempts.percentage}) filter (where ${quizAttempts.status} in ('submitted','expired'))), 0) as integer)`.as("avg_percentage"),
        })
        .from(quizAttempts)
        .where(and(eq(quizAttempts.quizId, id), eq(quizAttempts.organizationId, orgId))),
      db
        .select({ id: liveSessions.id, status: liveSessions.status })
        .from(liveSessions)
        .where(and(eq(liveSessions.quizId, id), eq(liveSessions.organizationId, orgId)))
        .orderBy(desc(liveSessions.createdAt)),
    ]);

    const isLive         = quiz.mode === "live";
    const latestSession = quizSessions[0] ?? null;
    const activeSession  = quizSessions.find((s) => ["lobby", "active", "question_result"].includes(s.status)) ?? null;
    const [livePCount] = latestSession
      ? await db
          .select({ cnt: sql<number>`cast(count(*) as integer)`.as("cnt") })
          .from(liveParticipants)
          .where(and(eq(liveParticipants.sessionId, latestSession.id), eq(liveParticipants.organizationId, orgId)))
      : [];

    // Standard statistics (quiz_attempts) — only for standard quizzes
    const completedCount = statRow?.completedCount ?? 0;
    const standardStats = isLive ? null : {
      completedCount,
      avgPercentage: statRow?.avgPercentage ?? 0,
      passRate: completedCount > 0 ? Math.round(((statRow?.passedCount ?? 0) / completedCount) * 100) : 0,
    };

    // Live statistics (live_participants across all sessions) — only for live quizzes
    let liveStats: QuizDetail["liveStats"] = null;
    if (isLive) {
      const liveSessionIds = quizSessions.map((s) => s.id);
      const [agg] = liveSessionIds.length
        ? await db
            .select({
              participantCount: sql<number>`cast(count(distinct ${liveParticipants.userId}) as integer)`.as("participant_count"),
              avgScore:         sql<number>`cast(coalesce(round(avg(${liveParticipants.totalScore})), 0) as integer)`.as("avg_score"),
              maxScore:         sql<number>`cast(coalesce(max(${liveParticipants.totalScore}), 0) as integer)`.as("max_score"),
            })
            .from(liveParticipants)
            .where(and(inArray(liveParticipants.sessionId, liveSessionIds), eq(liveParticipants.organizationId, orgId)))
        : [];
      liveStats = {
        sessionCount:     quizSessions.length,
        participantCount: agg?.participantCount ?? 0,
        avgScore:         agg?.avgScore ?? 0,
        maxScore:         agg?.maxScore ?? 0,
      };
    }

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
        attemptCount:         statRow?.attemptCount ?? 0,
        participantCount:     statRow?.participantCount ?? 0,
        activeSessionId:      activeSession?.id ?? null,
        liveSessionStatus:    latestSession?.status ?? null,
        liveParticipantCount: livePCount?.cnt ?? 0,
        targetCount:          targetRow?.cnt ?? 0,
        liveStartType:        quiz.liveStartType,
        liveScheduledAt:      quiz.liveScheduledAt,
        complianceDueAt:      quiz.complianceDueAt,
        standardStats,
        liveStats,
        compositions:         compRows,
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
