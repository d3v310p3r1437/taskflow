"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, desc, asc, ilike, count } from "drizzle-orm";
import { db } from "@/db";
import { wordsearchWords, normalizeWordSearchLanguage, type WordSearchLanguage } from "@/db/schema/wordsearch";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { validateWord, canonicalizeCategory } from "@/lib/wordsearch/normalize";
import { zodFieldErrors, type ActionResult } from "./types";
import { wordFormSchema, wordFiltersSchema, type WordFormInput, type WordFiltersInput } from "@/lib/validators/wordsearch";

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, "\\$&");
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: string })?.code === "23505";
}

const DUPLICATE_WORD_ERROR = "Энэ үг тухайн ангилал, хэлэнд аль хэдийн бүртгэлтэй байна.";

// ── Public types for UI ────────────────────────────────────────

export type WordListItem = {
  id:             string;
  category:       string;
  language:       WordSearchLanguage;
  word:           string;
  wordNormalized: string;
  isActive:       boolean;
  createdAt:      Date;
};

export type WordFilters = Partial<WordFiltersInput>;

// ── Categories (read-only, DISTINCT — чөлөөт текст тул лавлах хүснэгт байхгүй) ──

export async function getWordSearchCategories(): Promise<ActionResult<string[]>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .selectDistinct({ category: wordsearchWords.category })
      .from(wordsearchWords)
      .where(eq(wordsearchWords.organizationId, orgId))
      .orderBy(asc(wordsearchWords.category));

    return { ok: true, data: rows.map((r) => r.category) };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Ангилал татахад алдаа гарлаа." };
  }
}

// ── Words ────────────────────────────────────────────────────────

export async function getWordSearchWords(filters: WordFilters = {}): Promise<ActionResult<{
  words: WordListItem[];
  total: number;
}>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    const parsed = wordFiltersSchema.safeParse(filters);
    if (!parsed.success) return { ok: false, error: "Шүүлтийн параметр буруу." };
    const { category, language, isActive, search, page, pageSize } = parsed.data;
    const offset = (page - 1) * pageSize;

    const conditions = [eq(wordsearchWords.organizationId, orgId)];
    if (category)                conditions.push(eq(wordsearchWords.category, category));
    if (language)                conditions.push(eq(wordsearchWords.language, language));
    if (isActive !== undefined)  conditions.push(eq(wordsearchWords.isActive, isActive));
    if (search) {
      const like = `%${escapeLike(search)}%`;
      // wordNormalized-ыг ч хамруулснаар зай/зурааст мэдрэмтгий бус хайлт хийнэ
      // (ж: "улаанбаатархот" гэж бичихэд "Улаанбаатар хот" олдоно).
      const normalizedSearch = search.toUpperCase().replace(/[^A-ZА-ЯЁӨҮ]/g, "");
      conditions.push(
        normalizedSearch
          ? or(ilike(wordsearchWords.word, like), ilike(wordsearchWords.wordNormalized, `%${normalizedSearch}%`))!
          : ilike(wordsearchWords.word, like),
      );
    }

    const where = and(...conditions);

    const [totalRow] = await db
      .select({ cnt: count() })
      .from(wordsearchWords)
      .where(where);

    const rows = await db
      .select({
        id:             wordsearchWords.id,
        category:       wordsearchWords.category,
        language:       wordsearchWords.language,
        word:           wordsearchWords.word,
        wordNormalized: wordsearchWords.wordNormalized,
        isActive:       wordsearchWords.isActive,
        createdAt:      wordsearchWords.createdAt,
      })
      .from(wordsearchWords)
      .where(where)
      .orderBy(desc(wordsearchWords.createdAt))
      .limit(pageSize)
      .offset(offset);

    return {
      ok: true,
      data: {
        words: rows.map((r) => ({ ...r, language: normalizeWordSearchLanguage(r.language) })),
        total: Number(totalRow?.cnt ?? 0),
      },
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үг татахад алдаа гарлаа." };
  }
}

export async function createWord(input: WordFormInput): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    const parsed = wordFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { language, word } = parsed.data;
    const category = canonicalizeCategory(parsed.data.category);

    const validation = validateWord(word, language);
    if (!validation.ok) return { ok: false, error: validation.reason, fieldErrors: { word: validation.reason } };

    let w: { id: string };
    try {
      [w] = await db
        .insert(wordsearchWords)
        .values({
          organizationId: orgId,
          category,
          language,
          word:           word.trim(),
          wordNormalized: validation.normalized,
          createdBy:      session.user.id,
        })
        .returning({ id: wordsearchWords.id });
    } catch (err) {
      if (isUniqueViolation(err)) return { ok: false, error: DUPLICATE_WORD_ERROR, fieldErrors: { word: DUPLICATE_WORD_ERROR } };
      throw err;
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "wordsearch_word.created",
      targetType:     "wordsearch_word",
      targetId:       w.id,
      targetLabel:    word.slice(0, 60),
      summary:        `Үг олдогийн үг үүслээ: "${word.slice(0, 60)}"`,
    });

    revalidatePath("/wordsearch/bank");
    return { ok: true, data: { id: w.id } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үг үүсгэхэд алдаа гарлаа." };
  }
}

export async function updateWord(id: string, input: WordFormInput): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    const parsed = wordFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { language, word } = parsed.data;
    const category = canonicalizeCategory(parsed.data.category);

    const validation = validateWord(word, language);
    if (!validation.ok) return { ok: false, error: validation.reason, fieldErrors: { word: validation.reason } };

    const [existing] = await db
      .select({ id: wordsearchWords.id })
      .from(wordsearchWords)
      .where(and(eq(wordsearchWords.id, id), eq(wordsearchWords.organizationId, orgId)))
      .limit(1);
    if (!existing) return { ok: false, error: "Үг олдсонгүй." };

    try {
      await db
        .update(wordsearchWords)
        .set({
          category,
          language,
          word:           word.trim(),
          wordNormalized: validation.normalized,
          updatedAt:      new Date(),
        })
        .where(and(eq(wordsearchWords.id, id), eq(wordsearchWords.organizationId, orgId)));
    } catch (err) {
      if (isUniqueViolation(err)) return { ok: false, error: DUPLICATE_WORD_ERROR, fieldErrors: { word: DUPLICATE_WORD_ERROR } };
      throw err;
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "wordsearch_word.updated",
      targetType:     "wordsearch_word",
      targetId:       id,
      targetLabel:    word.slice(0, 60),
      summary:        `Үг олдогийн үг засагдлаа: "${word.slice(0, 60)}"`,
    });

    revalidatePath("/wordsearch/bank");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үг засахад алдаа гарлаа." };
  }
}

export async function toggleWordActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    const [w] = await db
      .select({ isActive: wordsearchWords.isActive, word: wordsearchWords.word })
      .from(wordsearchWords)
      .where(and(eq(wordsearchWords.id, id), eq(wordsearchWords.organizationId, orgId)))
      .limit(1);
    if (!w) return { ok: false, error: "Үг олдсонгүй." };

    await db
      .update(wordsearchWords)
      .set({ isActive: !w.isActive, updatedAt: new Date() })
      .where(and(eq(wordsearchWords.id, id), eq(wordsearchWords.organizationId, orgId)));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "wordsearch_word.toggled",
      targetType:     "wordsearch_word",
      targetId:       id,
      targetLabel:    w.word.slice(0, 60),
      summary:        `Үг олдогийн үг ${w.isActive ? "идэвхгүй" : "идэвхтэй"} болгогдлоо.`,
    });

    revalidatePath("/wordsearch/bank");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үгийн төлөв өөрчлөхөд алдаа гарлаа." };
  }
}

export async function deleteWord(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    const [w] = await db
      .select({ id: wordsearchWords.id, word: wordsearchWords.word })
      .from(wordsearchWords)
      .where(and(eq(wordsearchWords.id, id), eq(wordsearchWords.organizationId, orgId)))
      .limit(1);
    if (!w) return { ok: false, error: "Үг олдсонгүй." };

    try {
      await db
        .delete(wordsearchWords)
        .where(and(eq(wordsearchWords.id, id), eq(wordsearchWords.organizationId, orgId)));
    } catch (err) {
      // 23503 = foreign key violation — үг нэг буюу хэд хэдэн үг олдогт (wordsearch_placements,
      // идэвхтэй болон алгассан аль алинд нь) ашиглагдсан (wordId → restrict).
      if ((err as { code?: string })?.code === "23503") {
        return { ok: false, error: "Энэ үг нэг буюу хэд хэдэн үг олдогт ашиглагдсан тул устгах боломжгүй. Оронд нь идэвхгүй болгоно уу." };
      }
      throw err;
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "wordsearch_word.deleted",
      targetType:     "wordsearch_word",
      targetId:       id,
      targetLabel:    w.word.slice(0, 60),
      summary:        `Үг олдогийн үг устгагдлаа: "${w.word.slice(0, 60)}"`,
    });

    revalidatePath("/wordsearch/bank");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үг устгахад алдаа гарлаа." };
  }
}
