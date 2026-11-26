"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, desc, asc, ilike, sql, count, inArray } from "drizzle-orm";
import { planAnswerDiff } from "@/lib/quiz/answer-diff";
import { getCompositionShortfalls } from "@/lib/quiz/feasibility";
import { db } from "@/db";
import {
  quizCategories, quizQuestions, quizAnswers,
  quizAttemptQuestions, liveSessionQuestions, liveAnswers,
  QUIZ_DIFFICULTY_POINTS,
  type QuizDifficulty,
} from "@/db/schema/quiz";
import { crosswordQuestions } from "@/db/schema/crossword";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { privateStorage, parseOwnedUploadUrl, UPLOAD_PRESETS } from "@/lib/storage";
import { forgetUpload } from "@/lib/storage/registry";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  categoryFormSchema,
  questionFormSchema,
  type CategoryFormInput,
  type QuestionFormInput,
} from "@/lib/validators/quiz";


function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, "\\$&");
}

/** QUIZ-006: зөвхөн энэ байгууллагын `quiz/{orgId}/<uuid>.<ext>` зургийг устгана (traversal/бусад зам → алгасна). */
function deleteStorageFile(url: string, orgId: string): void {
  const owned = parseOwnedUploadUrl(url, { module: "quiz", orgId, allowedTypes: UPLOAD_PRESETS.image });
  if (!owned) return;
  void privateStorage.deleteFile(owned.key).then(() => forgetUpload(orgId, url)).catch(() => {});
}

/**
 * QUIZ-006: асуулт/хариултын зураг нь энэ байгууллагын `quiz/{orgId}/`-д хуулагдсан зураг байх ёстой.
 * `keep` — засварлах үеийн одоогийн утгууд (өөрчлөгдөөгүй бол дахин шалгахгүй).
 */
function invalidQuizImage(urls: (string | undefined)[], orgId: string, keep: Set<string | null> = new Set()): boolean {
  return urls.some((u) =>
    !!u && !keep.has(u) && !parseOwnedUploadUrl(u, { module: "quiz", orgId, allowedTypes: UPLOAD_PRESETS.image }),
  );
}

// ── Public types for UI ────────────────────────────────────────

export type CategoryListItem = {
  id: string;
  name: string;
  description: string | null;
  sortOrder: number;
  isActive: boolean;
  questionCount: number;
};

export type QuestionListItem = {
  id: string;
  categoryId: string;
  categoryName: string;
  text: string;
  imageUrl: string | null;
  difficulty: string;
  points: number;
  explanation: string | null;
  isActive: boolean;
  answerCount: number;
  createdAt: Date;
};

export type QuestionDetail = QuestionListItem & {
  answers: {
    id: string;
    text: string;
    imageUrl: string | null;
    isCorrect: boolean;
    sortOrder: number;
  }[];
};

export type QuestionStatsItem = {
  categoryId: string;
  categoryName: string;
  easy: number;
  medium: number;
  hard: number;
  total: number;
};

// ── Filters ────────────────────────────────────────────────────

export type QuestionFilters = {
  categoryId?: string;
  difficulty?: string;
  search?: string;
  page?: number;
  pageSize?: number;
};

// ── Category actions ───────────────────────────────────────────

export async function getCategories(): Promise<ActionResult<CategoryListItem[]>> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();
    void session;

    const cats = await db
      .select({
        id:          quizCategories.id,
        name:        quizCategories.name,
        description: quizCategories.description,
        sortOrder:   quizCategories.sortOrder,
        isActive:    quizCategories.isActive,
      })
      .from(quizCategories)
      .where(eq(quizCategories.organizationId, orgId))
      .orderBy(asc(quizCategories.sortOrder), asc(quizCategories.name));

    if (cats.length === 0) return { ok: true, data: [] };

    const catIds = cats.map((c) => c.id);
    const qCounts = await db
      .select({
        categoryId: quizQuestions.categoryId,
        cnt: sql<number>`cast(count(*) as integer)`.as("cnt"),
      })
      .from(quizQuestions)
      .where(and(
        eq(quizQuestions.organizationId, orgId),
        inArray(quizQuestions.categoryId, catIds),
      ))
      .groupBy(quizQuestions.categoryId);

    const countMap = new Map(qCounts.map((r) => [r.categoryId, Number(r.cnt)]));

    return {
      ok: true,
      data: cats.map((c) => ({ ...c, questionCount: countMap.get(c.id) ?? 0 })),
    };
  } catch {
    return { ok: false, error: "Ангилал татахад алдаа гарлаа." };
  }
}

export async function createCategory(input: CategoryFormInput): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();
    const parsed = categoryFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const [cat] = await db.transaction(async (tx) => {
      const [maxRow] = await tx
        .select({ maxSort: sql<number>`coalesce(max(sort_order), -1)`.as("maxSort") })
        .from(quizCategories)
        .where(eq(quizCategories.organizationId, orgId));

      return tx
        .insert(quizCategories)
        .values({
          organizationId: orgId,
          name:           parsed.data.name,
          description:    parsed.data.description || null,
          sortOrder:      (maxRow?.maxSort ?? -1) + 1,
        })
        .returning({ id: quizCategories.id });
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_category.created",
      targetType:     "quiz_category",
      targetId:       cat.id,
      targetLabel:    parsed.data.name,
      summary:        `"${parsed.data.name}" ангилал үүслээ.`,
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: { id: cat.id } };
  } catch {
    return { ok: false, error: "Ангилал үүсгэхэд алдаа гарлаа." };
  }
}

export async function updateCategory(id: string, input: CategoryFormInput): Promise<ActionResult> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();
    const parsed = categoryFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const [existing] = await db
      .select({ id: quizCategories.id, name: quizCategories.name })
      .from(quizCategories)
      .where(and(eq(quizCategories.id, id), eq(quizCategories.organizationId, orgId)))
      .limit(1);
    if (!existing) return { ok: false, error: "Ангилал олдсонгүй." };

    await db
      .update(quizCategories)
      .set({
        name:        parsed.data.name,
        description: parsed.data.description || null,
        updatedAt:   new Date(),
      })
      .where(and(eq(quizCategories.id, id), eq(quizCategories.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_category.updated",
      targetType:     "quiz_category",
      targetId:       id,
      targetLabel:    parsed.data.name,
      summary:        `"${existing.name}" → "${parsed.data.name}" ангилал засагдлаа.`,
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Ангилал засахад алдаа гарлаа." };
  }
}

export async function toggleCategoryActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const [cat] = await db
      .select({ isActive: quizCategories.isActive, name: quizCategories.name })
      .from(quizCategories)
      .where(and(eq(quizCategories.id, id), eq(quizCategories.organizationId, orgId)))
      .limit(1);
    if (!cat) return { ok: false, error: "Ангилал олдсонгүй." };

    await db
      .update(quizCategories)
      .set({ isActive: !cat.isActive, updatedAt: new Date() })
      .where(and(eq(quizCategories.id, id), eq(quizCategories.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_category.toggled",
      targetType:     "quiz_category",
      targetId:       id,
      targetLabel:    cat.name,
      summary:        `"${cat.name}" ангилал ${cat.isActive ? "идэвхгүй" : "идэвхтэй"} болгогдлоо.`,
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Ангилалын төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

export async function deleteCategory(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const [cat] = await db
      .select({ name: quizCategories.name })
      .from(quizCategories)
      .where(and(eq(quizCategories.id, id), eq(quizCategories.organizationId, orgId)))
      .limit(1);
    if (!cat) return { ok: false, error: "Ангилал олдсонгүй." };

    const [{ cnt }] = await db
      .select({ cnt: sql<number>`cast(count(*) as integer)` })
      .from(quizQuestions)
      .where(and(
        eq(quizQuestions.organizationId, orgId),
        eq(quizQuestions.categoryId, id),
      ));
    if (Number(cnt) > 0) {
      return { ok: false, error: `${Number(cnt)} асуулттай тул устгах боломжгүй.` };
    }

    // Crossword модуль (тусдаа хүснэгт) энэ ангиллыг ашиглаж болно — устгахад
    // category_id нь чимээгүйхэн null болохоос сэргийлж давхар шалгана.
    const [{ cnt: cwCnt }] = await db
      .select({ cnt: sql<number>`cast(count(*) as integer)` })
      .from(crosswordQuestions)
      .where(and(
        eq(crosswordQuestions.organizationId, orgId),
        eq(crosswordQuestions.categoryId, id),
      ));
    if (Number(cwCnt) > 0) {
      return { ok: false, error: `${Number(cwCnt)} үгийн сүлжээний асуулттай тул устгах боломжгүй.` };
    }

    await db
      .delete(quizCategories)
      .where(and(eq(quizCategories.id, id), eq(quizCategories.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_category.deleted",
      targetType:     "quiz_category",
      targetId:       id,
      targetLabel:    cat.name,
      summary:        `"${cat.name}" ангилал устгагдлаа.`,
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Ангилал устгахад алдаа гарлаа." };
  }
}

export async function reorderCategory(id: string, direction: "up" | "down"): Promise<ActionResult> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    await db.transaction(async (tx) => {
      const cats = await tx
        .select({ id: quizCategories.id, sortOrder: quizCategories.sortOrder })
        .from(quizCategories)
        .where(eq(quizCategories.organizationId, orgId))
        .orderBy(asc(quizCategories.sortOrder));

      const idx = cats.findIndex((c) => c.id === id);
      if (idx === -1) return;

      const swapIdx = direction === "up" ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= cats.length) return;

      const current = cats[idx];
      const swap    = cats[swapIdx];

      await tx.update(quizCategories)
        .set({ sortOrder: swap.sortOrder, updatedAt: new Date() })
        .where(and(eq(quizCategories.id, current.id), eq(quizCategories.organizationId, orgId)));
      await tx.update(quizCategories)
        .set({ sortOrder: current.sortOrder, updatedAt: new Date() })
        .where(and(eq(quizCategories.id, swap.id), eq(quizCategories.organizationId, orgId)));
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Эрэмбэ өөрчлөхөд алдаа гарлаа." };
  }
}

// ── Question actions ───────────────────────────────────────────

export async function getQuestions(filters: QuestionFilters = {}): Promise<ActionResult<{
  questions: QuestionListItem[];
  total: number;
}>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const { categoryId, difficulty, search, page = 1, pageSize = 20 } = filters;
    const offset = (page - 1) * pageSize;

    const conditions = [eq(quizQuestions.organizationId, orgId)];
    if (categoryId) conditions.push(eq(quizQuestions.categoryId, categoryId));
    if (difficulty) conditions.push(eq(quizQuestions.difficulty, difficulty));
    if (search)     conditions.push(ilike(quizQuestions.text, `%${escapeLike(search)}%`));

    const where = and(...conditions);

    const [totalRow] = await db
      .select({ cnt: count() })
      .from(quizQuestions)
      .where(where);

    const rows = await db
      .select({
        id:           quizQuestions.id,
        categoryId:   quizQuestions.categoryId,
        categoryName: quizCategories.name,
        text:         quizQuestions.text,
        imageUrl:     quizQuestions.imageUrl,
        difficulty:   quizQuestions.difficulty,
        points:       quizQuestions.points,
        explanation:  quizQuestions.explanation,
        isActive:     quizQuestions.isActive,
        createdAt:    quizQuestions.createdAt,
      })
      .from(quizQuestions)
      .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
      .where(where)
      .orderBy(desc(quizQuestions.createdAt))
      .limit(pageSize)
      .offset(offset);

    if (rows.length === 0) return { ok: true, data: { questions: [], total: Number(totalRow?.cnt ?? 0) } };

    const qIds = rows.map((r) => r.id);
    const aCounts = await db
      .select({
        questionId: quizAnswers.questionId,
        cnt: sql<number>`cast(count(*) as integer)`.as("cnt"),
      })
      .from(quizAnswers)
      .where(inArray(quizAnswers.questionId, qIds))
      .groupBy(quizAnswers.questionId);

    const aCountMap = new Map(aCounts.map((r) => [r.questionId, Number(r.cnt)]));

    return {
      ok: true,
      data: {
        questions: rows.map((r) => ({ ...r, answerCount: aCountMap.get(r.id) ?? 0 })),
        total: Number(totalRow?.cnt ?? 0),
      },
    };
  } catch {
    return { ok: false, error: "Асуулт татахад алдаа гарлаа." };
  }
}

export async function getQuestionDetail(id: string): Promise<ActionResult<QuestionDetail>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const [q] = await db
      .select({
        id:           quizQuestions.id,
        categoryId:   quizQuestions.categoryId,
        categoryName: quizCategories.name,
        text:         quizQuestions.text,
        imageUrl:     quizQuestions.imageUrl,
        difficulty:   quizQuestions.difficulty,
        points:       quizQuestions.points,
        explanation:  quizQuestions.explanation,
        isActive:     quizQuestions.isActive,
        createdAt:    quizQuestions.createdAt,
      })
      .from(quizQuestions)
      .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
      .where(and(eq(quizQuestions.id, id), eq(quizQuestions.organizationId, orgId)))
      .limit(1);

    if (!q) return { ok: false, error: "Асуулт олдсонгүй." };

    const answers = await db
      .select({
        id:        quizAnswers.id,
        text:      quizAnswers.text,
        imageUrl:  quizAnswers.imageUrl,
        isCorrect: quizAnswers.isCorrect,
        sortOrder: quizAnswers.sortOrder,
      })
      .from(quizAnswers)
      .where(and(eq(quizAnswers.questionId, id), eq(quizAnswers.organizationId, orgId)))
      .orderBy(asc(quizAnswers.sortOrder));

    return { ok: true, data: { ...q, answerCount: answers.length, answers } };
  } catch {
    return { ok: false, error: "Асуулт татахад алдаа гарлаа." };
  }
}

export async function createQuestion(input: QuestionFormInput): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();
    const parsed = questionFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { categoryId, text, imageUrl, difficulty, explanation, answers } = parsed.data;
    if (invalidQuizImage([imageUrl, ...answers.map((a) => a.imageUrl)], orgId)) {
      return { ok: false, error: "Зургийн холбоос буруу байна. Зургаа дахин хуулна уу." };
    }

    // Category belongs to org check
    const [cat] = await db
      .select({ id: quizCategories.id })
      .from(quizCategories)
      .where(and(eq(quizCategories.id, categoryId), eq(quizCategories.organizationId, orgId)))
      .limit(1);
    if (!cat) return { ok: false, error: "Ангилал олдсонгүй." };

    const correctCount = answers.filter((a) => a.isCorrect).length;
    if (answers.length < 2 || answers.length > 6) return { ok: false, error: "Хариултын тоо 2–6 байх ёстой." };
    if (correctCount !== 1) return { ok: false, error: "Яг нэг зөв хариулт сонгоно уу." };

    const points = QUIZ_DIFFICULTY_POINTS[difficulty as QuizDifficulty];

    const questionId = await db.transaction(async (tx) => {
      const [q] = await tx
        .insert(quizQuestions)
        .values({
          organizationId: orgId,
          categoryId,
          text,
          imageUrl:    imageUrl || null,
          difficulty,
          points,
          explanation: explanation || null,
          createdBy:   session.user.id,
        })
        .returning({ id: quizQuestions.id });

      await tx.insert(quizAnswers).values(
        answers.map((a, idx) => ({
          questionId:     q.id,
          organizationId: orgId,
          text:           a.text,
          imageUrl:       a.imageUrl || null,
          isCorrect:      a.isCorrect,
          sortOrder:      idx,
        })),
      );

      return q.id;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_question.created",
      targetType:     "quiz_question",
      targetId:       questionId,
      targetLabel:    text.slice(0, 60),
      summary:        `Асуулт үүслээ: "${text.slice(0, 60)}"`,
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: { id: questionId } };
  } catch {
    return { ok: false, error: "Асуулт үүсгэхэд алдаа гарлаа." };
  }
}

export async function updateQuestion(id: string, input: QuestionFormInput): Promise<ActionResult> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();
    const parsed = questionFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { categoryId, text, imageUrl, difficulty, explanation, answers } = parsed.data;

    const [existing] = await db
      .select({ id: quizQuestions.id, imageUrl: quizQuestions.imageUrl })
      .from(quizQuestions)
      .where(and(eq(quizQuestions.id, id), eq(quizQuestions.organizationId, orgId)))
      .limit(1);
    if (!existing) return { ok: false, error: "Асуулт олдсонгүй." };

    const oldAnswerRows = await db
      .select({ imageUrl: quizAnswers.imageUrl })
      .from(quizAnswers)
      .where(and(eq(quizAnswers.questionId, id), eq(quizAnswers.organizationId, orgId)));

    const keepUrls = new Set<string | null>([existing.imageUrl, ...oldAnswerRows.map((a) => a.imageUrl)]);
    if (invalidQuizImage([imageUrl, ...answers.map((a) => a.imageUrl)], orgId, keepUrls)) {
      return { ok: false, error: "Зургийн холбоос буруу байна. Зургаа дахин хуулна уу." };
    }

    const [cat] = await db
      .select({ id: quizCategories.id })
      .from(quizCategories)
      .where(and(eq(quizCategories.id, categoryId), eq(quizCategories.organizationId, orgId)))
      .limit(1);
    if (!cat) return { ok: false, error: "Ангилал олдсонгүй." };

    const correctCount = answers.filter((a) => a.isCorrect).length;
    if (answers.length < 2 || answers.length > 6) return { ok: false, error: "Хариултын тоо 2–6 байх ёстой." };
    if (correctCount !== 1) return { ok: false, error: "Яг нэг зөв хариулт сонгоно уу." };

    const points = QUIZ_DIFFICULTY_POINTS[difficulty as QuizDifficulty];

    // QUIZ-005: хариултыг id-гаар нь засна (DELETE+INSERT хийвэл оролдлогын selected_answer_id
    // хүчингүй болно). Оролдлого/live-д сонгогдсон эсвэл зөв хариултын snapshot болсон
    // хариултыг устгахыг хориглоно — оронд нь асуултыг идэвхгүй болгоно.
    const diffError = await db.transaction(async (tx) => {
      await tx.select({ id: quizQuestions.id }).from(quizQuestions)
        .where(and(eq(quizQuestions.id, id), eq(quizQuestions.organizationId, orgId)))
        .for("update");
      const existingAnswers = await tx
        .select({ id: quizAnswers.id })
        .from(quizAnswers)
        .where(and(eq(quizAnswers.questionId, id), eq(quizAnswers.organizationId, orgId)));
      const existingIds = existingAnswers.map((a) => a.id);
      const [attemptRefs, liveRefs] = existingIds.length === 0 ? [[], []] : await Promise.all([
        tx.select({ a: quizAttemptQuestions.selectedAnswerId, c: quizAttemptQuestions.correctAnswerId })
          .from(quizAttemptQuestions)
          .where(and(
            eq(quizAttemptQuestions.questionId, id),
            or(inArray(quizAttemptQuestions.selectedAnswerId, existingIds), inArray(quizAttemptQuestions.correctAnswerId, existingIds)),
          )),
        tx.select({ a: liveAnswers.selectedAnswerId })
          .from(liveAnswers)
          .where(and(eq(liveAnswers.questionId, id), inArray(liveAnswers.selectedAnswerId, existingIds))),
      ]);
      const referenced = new Set<string>();
      for (const r of attemptRefs as { a: string | null; c?: string | null }[]) {
        if (r.a) referenced.add(r.a);
        if (r.c) referenced.add(r.c);
      }
      for (const r of liveRefs as { a: string | null }[]) if (r.a) referenced.add(r.a);

      const diff = planAnswerDiff(existingIds, answers, referenced);
      if (!diff.ok) {
        return diff.reason === "in_use"
          ? "Устгах гэж буй хариултыг оролдлогод сонгосон тул устгах боломжгүй. Хариултын текстийг засах, эсвэл асуултыг идэвхгүй болгоод шинээр үүсгэнэ үү."
          : "Хариултын мэдээлэл зөрүүтэй байна. Хуудсыг дахин ачаална уу.";
      }

      await tx
        .update(quizQuestions)
        .set({
          categoryId,
          text,
          imageUrl:    imageUrl || null,
          difficulty,
          points,
          explanation: explanation || null,
          updatedAt:   new Date(),
        })
        .where(and(eq(quizQuestions.id, id), eq(quizQuestions.organizationId, orgId)));

      if (diff.remove.length > 0) {
        await tx.delete(quizAnswers).where(and(eq(quizAnswers.questionId, id), inArray(quizAnswers.id, diff.remove)));
      }
      for (const a of diff.update) {
        await tx.update(quizAnswers)
          .set({ text: a.text, imageUrl: a.imageUrl || null, isCorrect: a.isCorrect, sortOrder: a.sortOrder })
          .where(and(eq(quizAnswers.id, a.id), eq(quizAnswers.questionId, id)));
      }
      if (diff.insert.length > 0) {
        await tx.insert(quizAnswers).values(
          diff.insert.map((a) => ({
            questionId:     id,
            organizationId: orgId,
            text:           a.text,
            imageUrl:       a.imageUrl || null,
            isCorrect:      a.isCorrect,
            sortOrder:      a.sortOrder,
          })),
        );
      }
      return null;
    });
    if (diffError) return { ok: false, error: diffError };

    // Fire-and-forget cleanup of orphaned images
    const newUrlSet = new Set([imageUrl || null, ...answers.map((a) => a.imageUrl || null)]);
    const oldUrls = [existing.imageUrl, ...oldAnswerRows.map((a) => a.imageUrl)];
    for (const url of oldUrls) {
      if (url && !newUrlSet.has(url)) deleteStorageFile(url, orgId);
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_question.updated",
      targetType:     "quiz_question",
      targetId:       id,
      targetLabel:    text.slice(0, 60),
      summary:        `Асуулт засагдлаа: "${text.slice(0, 60)}"`,
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Асуулт засахад алдаа гарлаа." };
  }
}

export async function toggleQuestionActive(id: string): Promise<ActionResult<{ shortQuizzes: string[] }>> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const [q] = await db
      .select({ isActive: quizQuestions.isActive, text: quizQuestions.text })
      .from(quizQuestions)
      .where(and(eq(quizQuestions.id, id), eq(quizQuestions.organizationId, orgId)))
      .limit(1);
    if (!q) return { ok: false, error: "Асуулт олдсонгүй." };

    await db
      .update(quizQuestions)
      .set({ isActive: !q.isActive, updatedAt: new Date() })
      .where(and(eq(quizQuestions.id, id), eq(quizQuestions.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_question.toggled",
      targetType:     "quiz_question",
      targetId:       id,
      targetLabel:    q.text.slice(0, 60),
      summary:        `Асуулт ${q.isActive ? "идэвхгүй" : "идэвхтэй"} болгогдлоо.`,
    });

    // QUIZ-009: идэвхгүй болгосноор нийтлэгдсэн тестийн найрлага дутвал анхааруулна.
    // Төлөв аль хэдийн өөрчлөгдсөн тул анхааруулгын алдаа үйлдлийг «алдаа» болгохгүй.
    const shortQuizzes = q.isActive
      ? await getCompositionShortfalls(orgId).then((r) => [...new Set(r.map((x) => x.title))]).catch(() => [] as string[])
      : [];

    revalidatePath("/quiz/bank");
    return { ok: true, data: { shortQuizzes } };
  } catch {
    return { ok: false, error: "Асуултын төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

export async function deleteQuestion(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const [q] = await db
      .select({ id: quizQuestions.id, text: quizQuestions.text, imageUrl: quizQuestions.imageUrl })
      .from(quizQuestions)
      .where(and(eq(quizQuestions.id, id), eq(quizQuestions.organizationId, orgId)))
      .limit(1);
    if (!q) return { ok: false, error: "Асуулт олдсонгүй." };

    // QUIZ-013: оролдлого/live-д ашиглагдсан асуултыг устгахгүй (bulk устгалтай нэг дүрэм) —
    // өмнө нь FK алдаагаар ерөнхий «алдаа гарлаа» гэж буцаадаг байсан.
    const [usedAttempt, usedLiveQ, usedLiveA] = await Promise.all([
      db.select({ id: quizAttemptQuestions.id }).from(quizAttemptQuestions).where(eq(quizAttemptQuestions.questionId, id)).limit(1),
      db.select({ id: liveSessionQuestions.id }).from(liveSessionQuestions).where(eq(liveSessionQuestions.questionId, id)).limit(1),
      db.select({ id: liveAnswers.id }).from(liveAnswers).where(eq(liveAnswers.questionId, id)).limit(1),
    ]);
    if (usedAttempt.length || usedLiveQ.length || usedLiveA.length) {
      return { ok: false, error: "Энэ асуулт тест эсвэл тэмцээнд ашиглагдсан тул устгах боломжгүй. Оронд нь идэвхгүй болгоно уу." };
    }

    const answerRows = await db
      .select({ imageUrl: quizAnswers.imageUrl })
      .from(quizAnswers)
      .where(and(eq(quizAnswers.questionId, id), eq(quizAnswers.organizationId, orgId)));

    await db.transaction(async (tx) => {
      await tx.delete(quizAnswers).where(eq(quizAnswers.questionId, id));
      await tx.delete(quizQuestions).where(and(
        eq(quizQuestions.id, id),
        eq(quizQuestions.organizationId, orgId),
      ));
    });

    // Fire-and-forget cleanup of all associated images
    for (const url of [q.imageUrl, ...answerRows.map((a) => a.imageUrl)]) {
      if (url) deleteStorageFile(url, orgId);
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_question.deleted",
      targetType:     "quiz_question",
      targetId:       id,
      targetLabel:    q.text.slice(0, 60),
      summary:        `Асуулт устгагдлаа: "${q.text.slice(0, 60)}"`,
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Асуулт устгахад алдаа гарлаа." };
  }
}

const BULK_DELETE_LIMIT = 100;

export type BulkDeleteResult = {
  deleted: number;
  skippedInUse: number;
};

export async function bulkDeleteQuestions(
  questionIds: string[],
): Promise<ActionResult<BulkDeleteResult>> {
  try {
    const session = await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    if (!Array.isArray(questionIds) || questionIds.length === 0) {
      return { ok: false, error: "Асуулт сонгогдоогүй байна." };
    }

    // Deduplicate + enforce batch limit (guard against accidental/DoS mass delete)
    const uniqueIds = [...new Set(questionIds)];
    if (uniqueIds.length > BULK_DELETE_LIMIT) {
      return { ok: false, error: `Нэг удаад дээд тал нь ${BULK_DELETE_LIMIT} асуулт устгах боломжтой.` };
    }

    // Org isolation: keep only IDs that belong to this org. Foreign IDs are ignored.
    const owned = await db
      .select({ id: quizQuestions.id, text: quizQuestions.text, imageUrl: quizQuestions.imageUrl })
      .from(quizQuestions)
      .where(and(
        eq(quizQuestions.organizationId, orgId),
        inArray(quizQuestions.id, uniqueIds),
      ));
    if (owned.length === 0) return { ok: false, error: "Устгах асуулт олдсонгүй." };

    const ownedIds = owned.map((q) => q.id);

    // Pre-check: questions snapshotted into a real attempt / live session are in use.
    // Delete is REJECTED for these (matches single-delete FK restrict rule) — we skip them.
    const inUse = new Set<string>();
    const [attemptRows, liveQRows, liveARows] = await Promise.all([
      db.select({ questionId: quizAttemptQuestions.questionId })
        .from(quizAttemptQuestions)
        .where(inArray(quizAttemptQuestions.questionId, ownedIds)),
      db.select({ questionId: liveSessionQuestions.questionId })
        .from(liveSessionQuestions)
        .where(inArray(liveSessionQuestions.questionId, ownedIds)),
      db.select({ questionId: liveAnswers.questionId })
        .from(liveAnswers)
        .where(inArray(liveAnswers.questionId, ownedIds)),
    ]);
    for (const r of attemptRows) inUse.add(r.questionId);
    for (const r of liveQRows)  inUse.add(r.questionId);
    for (const r of liveARows)  inUse.add(r.questionId);

    const deletable = owned.filter((q) => !inUse.has(q.id));
    if (deletable.length === 0) {
      return { ok: true, data: { deleted: 0, skippedInUse: owned.length } };
    }

    // Fetch answer image URLs up front (for storage cleanup after successful deletes).
    const answerRows = await db
      .select({ questionId: quizAnswers.questionId, imageUrl: quizAnswers.imageUrl })
      .from(quizAnswers)
      .where(and(
        eq(quizAnswers.organizationId, orgId),
        inArray(quizAnswers.questionId, deletable.map((q) => q.id)),
      ));
    const answerImagesByQuestion = new Map<string, (string | null)[]>();
    for (const r of answerRows) {
      const list = answerImagesByQuestion.get(r.questionId) ?? [];
      list.push(r.imageUrl);
      answerImagesByQuestion.set(r.questionId, list);
    }

    // Delete inside per-question SAVEPOINTs so a TOCTOU race (a question that
    // became in-use between the pre-check and now → FK restrict throw) only rolls
    // back that one question instead of aborting the whole batch.
    const deletedIds: string[] = [];
    let raceSkipped = 0;
    await db.transaction(async (tx) => {
      for (const q of deletable) {
        try {
          await tx.transaction(async (stx) => {
            await stx.delete(quizAnswers).where(and(
              eq(quizAnswers.questionId, q.id),
              eq(quizAnswers.organizationId, orgId),
            ));
            await stx.delete(quizQuestions).where(and(
              eq(quizQuestions.id, q.id),
              eq(quizQuestions.organizationId, orgId),
            ));
          });
          deletedIds.push(q.id);
        } catch (err) {
          // Only a foreign-key violation (23503) means the question became in-use
          // between the pre-check and now (TOCTOU) — skip it. Any other error is a
          // real failure; rethrow so the whole batch aborts and surfaces an error.
          if ((err as { code?: string })?.code === "23503") {
            raceSkipped++;
          } else {
            throw err;
          }
        }
      }
    });

    // Fire-and-forget cleanup of images for successfully deleted questions only.
    const deletedSet = new Set(deletedIds);
    for (const q of deletable) {
      if (!deletedSet.has(q.id)) continue;
      const urls = [q.imageUrl, ...(answerImagesByQuestion.get(q.id) ?? [])];
      for (const url of urls) if (url) deleteStorageFile(url, orgId);
    }

    const skippedInUse = inUse.size + raceSkipped;

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "quiz_question.bulk_deleted",
      targetType:     "quiz_question",
      targetId:       null,
      targetLabel:    `${deletedIds.length} асуулт`,
      summary:        `${deletedIds.length} асуулт устгагдлаа${skippedInUse > 0 ? `, ${skippedInUse} нь тестэд ашиглагдсан тул алгасагдлаа` : ""}.`,
    });

    revalidatePath("/quiz/bank");
    return { ok: true, data: { deleted: deletedIds.length, skippedInUse } };
  } catch {
    return { ok: false, error: "Асуулт устгахад алдаа гарлаа." };
  }
}

export async function getQuestionStats(): Promise<ActionResult<QuestionStatsItem[]>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    const cats = await db
      .select({ id: quizCategories.id, name: quizCategories.name })
      .from(quizCategories)
      .where(and(eq(quizCategories.organizationId, orgId), eq(quizCategories.isActive, true)))
      .orderBy(asc(quizCategories.sortOrder));

    if (cats.length === 0) return { ok: true, data: [] };

    const rows = await db
      .select({
        categoryId: quizQuestions.categoryId,
        difficulty: quizQuestions.difficulty,
        cnt: sql<number>`cast(count(*) as integer)`.as("cnt"),
      })
      .from(quizQuestions)
      .where(and(eq(quizQuestions.organizationId, orgId), eq(quizQuestions.isActive, true)))
      .groupBy(quizQuestions.categoryId, quizQuestions.difficulty);

    const statMap = new Map<string, { easy: number; medium: number; hard: number }>();
    for (const r of rows) {
      if (!statMap.has(r.categoryId)) statMap.set(r.categoryId, { easy: 0, medium: 0, hard: 0 });
      const s = statMap.get(r.categoryId)!;
      if (r.difficulty === "easy")   s.easy   += Number(r.cnt);
      if (r.difficulty === "medium") s.medium += Number(r.cnt);
      if (r.difficulty === "hard")   s.hard   += Number(r.cnt);
    }

    return {
      ok: true,
      data: cats.map((c) => {
        const s = statMap.get(c.id) ?? { easy: 0, medium: 0, hard: 0 };
        return { categoryId: c.id, categoryName: c.name, ...s, total: s.easy + s.medium + s.hard };
      }),
    };
  } catch {
    return { ok: false, error: "Статистик татахад алдаа гарлаа." };
  }
}
