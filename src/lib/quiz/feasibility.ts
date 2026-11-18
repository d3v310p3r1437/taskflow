// QUIZ-009: нийтлэгдсэн тестийн найрлага (ангилал+түвшин × тоо)-д хүрэлцэх идэвхтэй асуулт байгаа эсэх.
// Найрлага дутвал startAttempt оролдлого үүсгэхгүй ("noqs") тул нийтлэх/асуулт идэвхгүй болгох үед шалгана.

import { db } from "@/db";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import { quizComposition, quizQuestions, quizzes } from "@/db/schema/quiz";

export interface CompositionShortfall {
  quizId: string;
  title: string;
  categoryId: string;
  difficulty: string;
  need: number;
  have: number;
}

/** Pure: найрлага бүрийг боломжит асуултын тоотой тулгана. */
export function findShortfalls(
  comps: { quizId: string; title: string; categoryId: string; difficulty: string; questionCount: number }[],
  available: Map<string, number>,
): CompositionShortfall[] {
  return comps
    .map((c) => ({
      quizId: c.quizId, title: c.title, categoryId: c.categoryId, difficulty: c.difficulty,
      need: c.questionCount, have: available.get(`${c.categoryId}:${c.difficulty}`) ?? 0,
    }))
    .filter((s) => s.have < s.need);
}

/**
 * @param quizId тодорхой тест (нийтлэх үед), эсвэл байхгүй бол бүх нийтлэгдсэн standard/compliance тест.
 */
export async function getCompositionShortfalls(orgId: string, quizId?: string): Promise<CompositionShortfall[]> {
  const comps = await db
    .select({
      quizId: quizComposition.quizId, title: quizzes.title,
      categoryId: quizComposition.categoryId, difficulty: quizComposition.difficulty,
      questionCount: quizComposition.questionCount,
    })
    .from(quizComposition)
    .innerJoin(quizzes, eq(quizzes.id, quizComposition.quizId))
    .where(and(
      eq(quizzes.organizationId, orgId),
      quizId ? eq(quizzes.id, quizId) : and(eq(quizzes.status, "published"), inArray(quizzes.mode, ["standard", "compliance"])),
      ne(quizzes.mode, "live"),
    ));
  if (comps.length === 0) return [];

  const catIds = [...new Set(comps.map((c) => c.categoryId))];
  const rows = await db
    .select({
      categoryId: quizQuestions.categoryId,
      difficulty: quizQuestions.difficulty,
      cnt: sql<number>`count(*)::int`,
    })
    .from(quizQuestions)
    .where(and(
      eq(quizQuestions.organizationId, orgId),
      eq(quizQuestions.isActive, true),
      inArray(quizQuestions.categoryId, catIds),
    ))
    .groupBy(quizQuestions.categoryId, quizQuestions.difficulty);
  return findShortfalls(comps, new Map(rows.map((r) => [`${r.categoryId}:${r.difficulty}`, Number(r.cnt)])));
}
