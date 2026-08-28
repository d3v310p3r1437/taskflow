"use server";

import { revalidatePath } from "next/cache";
import { eq, and, desc, asc, ilike, count } from "drizzle-orm";
import { db } from "@/db";
import { crosswordQuestions } from "@/db/schema/crossword";
import { quizCategories } from "@/db/schema/quiz";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { validateAnswer } from "@/lib/crossword/normalize";
import { zodFieldErrors, type ActionResult } from "./types";
import { questionFormSchema, type QuestionFormInput } from "@/lib/validators/crossword";

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, "\\$&");
}

// ── Public types for UI ────────────────────────────────────────

export type CategoryOption = {
  id:   string;
  name: string;
};

export type QuestionListItem = {
  id:               string;
  categoryId:       string | null;
  categoryName:     string | null;
  question:         string;
  answer:           string;
  answerNormalized: string;
  isActive:         boolean;
  createdAt:        Date;
};

export type QuestionFilters = {
  isActive?: boolean;
  search?:   string;
  page?:     number;
  pageSize?: number;
};

// ── Categories (read-only, quiz_categories дахин ашиглана) ─────

export async function getCrosswordCategories(): Promise<ActionResult<CategoryOption[]>> {
  try {
    await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const cats = await db
      .select({ id: quizCategories.id, name: quizCategories.name })
      .from(quizCategories)
      .where(and(eq(quizCategories.organizationId, orgId), eq(quizCategories.isActive, true)))
      .orderBy(asc(quizCategories.sortOrder), asc(quizCategories.name));

    return { ok: true, data: cats };
  } catch {
    return { ok: false, error: "Ангилал татахад алдаа гарлаа." };
  }
}

// ── Questions ────────────────────────────────────────────────────

export async function getCrosswordQuestions(filters: QuestionFilters = {}): Promise<ActionResult<{
  questions: QuestionListItem[];
  total:     number;
}>> {
  try {
    await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const { isActive, search, page = 1, pageSize = 20 } = filters;
    const offset = (page - 1) * pageSize;

    const conditions = [eq(crosswordQuestions.organizationId, orgId)];
    if (isActive !== undefined) conditions.push(eq(crosswordQuestions.isActive, isActive));
    if (search) conditions.push(ilike(crosswordQuestions.question, `%${escapeLike(search)}%`));

    const where = and(...conditions);

    const [totalRow] = await db
      .select({ cnt: count() })
      .from(crosswordQuestions)
      .where(where);

    const rows = await db
      .select({
        id:               crosswordQuestions.id,
        categoryId:       crosswordQuestions.categoryId,
        categoryName:     quizCategories.name,
        question:         crosswordQuestions.question,
        answer:           crosswordQuestions.answer,
        answerNormalized: crosswordQuestions.answerNormalized,
        isActive:         crosswordQuestions.isActive,
        createdAt:        crosswordQuestions.createdAt,
      })
      .from(crosswordQuestions)
      .leftJoin(quizCategories, and(
        eq(crosswordQuestions.categoryId, quizCategories.id),
        eq(quizCategories.organizationId, orgId),
      ))
      .where(where)
      .orderBy(desc(crosswordQuestions.createdAt))
      .limit(pageSize)
      .offset(offset);

    return { ok: true, data: { questions: rows, total: Number(totalRow?.cnt ?? 0) } };
  } catch {
    return { ok: false, error: "Асуулт татахад алдаа гарлаа." };
  }
}

export async function createCrosswordQuestion(input: QuestionFormInput): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();
    const parsed = questionFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { categoryId, question, answer } = parsed.data;

    const validation = validateAnswer(answer);
    if (!validation.ok) return { ok: false, error: validation.reason, fieldErrors: { answer: validation.reason } };

    let resolvedCategoryId: string | null = null;
    if (categoryId) {
      const [cat] = await db
        .select({ id: quizCategories.id })
        .from(quizCategories)
        .where(and(eq(quizCategories.id, categoryId), eq(quizCategories.organizationId, orgId)))
        .limit(1);
      if (!cat) return { ok: false, error: "Ангилал олдсонгүй." };
      resolvedCategoryId = cat.id;
    }

    const [q] = await db
      .insert(crosswordQuestions)
      .values({
        organizationId:   orgId,
        categoryId:       resolvedCategoryId,
        question,
        answer:           answer.trim(),
        answerNormalized: validation.normalized,
        createdBy:        session.user.id,
      })
      .returning({ id: crosswordQuestions.id });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "crossword_question.created",
      targetType:     "crossword_question",
      targetId:       q.id,
      targetLabel:    question.slice(0, 60),
      summary:        `Үгийн сүлжээний асуулт үүслээ: "${question.slice(0, 60)}"`,
    });

    revalidatePath("/crossword/bank");
    return { ok: true, data: { id: q.id } };
  } catch {
    return { ok: false, error: "Асуулт үүсгэхэд алдаа гарлаа." };
  }
}

export async function updateCrosswordQuestion(id: string, input: QuestionFormInput): Promise<ActionResult> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();
    const parsed = questionFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { categoryId, question, answer } = parsed.data;

    const validation = validateAnswer(answer);
    if (!validation.ok) return { ok: false, error: validation.reason, fieldErrors: { answer: validation.reason } };

    const [existing] = await db
      .select({ id: crosswordQuestions.id })
      .from(crosswordQuestions)
      .where(and(eq(crosswordQuestions.id, id), eq(crosswordQuestions.organizationId, orgId)))
      .limit(1);
    if (!existing) return { ok: false, error: "Асуулт олдсонгүй." };

    let resolvedCategoryId: string | null = null;
    if (categoryId) {
      const [cat] = await db
        .select({ id: quizCategories.id })
        .from(quizCategories)
        .where(and(eq(quizCategories.id, categoryId), eq(quizCategories.organizationId, orgId)))
        .limit(1);
      if (!cat) return { ok: false, error: "Ангилал олдсонгүй." };
      resolvedCategoryId = cat.id;
    }

    await db
      .update(crosswordQuestions)
      .set({
        categoryId:       resolvedCategoryId,
        question,
        answer:           answer.trim(),
        answerNormalized: validation.normalized,
        updatedAt:        new Date(),
      })
      .where(and(eq(crosswordQuestions.id, id), eq(crosswordQuestions.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "crossword_question.updated",
      targetType:     "crossword_question",
      targetId:       id,
      targetLabel:    question.slice(0, 60),
      summary:        `Үгийн сүлжээний асуулт засагдлаа: "${question.slice(0, 60)}"`,
    });

    revalidatePath("/crossword/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Асуулт засахад алдаа гарлаа." };
  }
}

export async function toggleCrosswordQuestionActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [q] = await db
      .select({ isActive: crosswordQuestions.isActive, question: crosswordQuestions.question })
      .from(crosswordQuestions)
      .where(and(eq(crosswordQuestions.id, id), eq(crosswordQuestions.organizationId, orgId)))
      .limit(1);
    if (!q) return { ok: false, error: "Асуулт олдсонгүй." };

    await db
      .update(crosswordQuestions)
      .set({ isActive: !q.isActive, updatedAt: new Date() })
      .where(and(eq(crosswordQuestions.id, id), eq(crosswordQuestions.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "crossword_question.toggled",
      targetType:     "crossword_question",
      targetId:       id,
      targetLabel:    q.question.slice(0, 60),
      summary:        `Үгийн сүлжээний асуулт ${q.isActive ? "идэвхгүй" : "идэвхтэй"} болгогдлоо.`,
    });

    revalidatePath("/crossword/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Асуултын төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

export async function deleteCrosswordQuestion(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [q] = await db
      .select({ id: crosswordQuestions.id, question: crosswordQuestions.question })
      .from(crosswordQuestions)
      .where(and(eq(crosswordQuestions.id, id), eq(crosswordQuestions.organizationId, orgId)))
      .limit(1);
    if (!q) return { ok: false, error: "Асуулт олдсонгүй." };

    try {
      await db
        .delete(crosswordQuestions)
        .where(and(eq(crosswordQuestions.id, id), eq(crosswordQuestions.organizationId, orgId)));
    } catch (err) {
      // 23503 = foreign key violation — асуулт нэг буюу хэд хэдэн үгийн сүлжээнд
      // (crossword_placements, идэвхтэй болон алгассан аль алинд нь) ашиглагдсан.
      if ((err as { code?: string })?.code === "23503") {
        return { ok: false, error: "Энэ асуулт нэг буюу хэд хэдэн үгийн сүлжээнд ашиглагдсан тул устгах боломжгүй. Оронд нь идэвхгүй болгоно уу." };
      }
      throw err;
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "crossword_question.deleted",
      targetType:     "crossword_question",
      targetId:       id,
      targetLabel:    q.question.slice(0, 60),
      summary:        `Үгийн сүлжээний асуулт устгагдлаа: "${q.question.slice(0, 60)}"`,
    });

    revalidatePath("/crossword/bank");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Асуулт устгахад алдаа гарлаа." };
  }
}
