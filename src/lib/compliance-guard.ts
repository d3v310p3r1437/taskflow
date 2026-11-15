import { cache } from "react";
import { and, eq, lt, isNotNull, notExists, sql } from "drizzle-orm";
import { db } from "@/db";
import { quizzes, quizTargets, quizAttempts } from "@/db/schema/quiz";

// ── Compliance хаалтаас ЧӨЛӨӨЛӨГДӨХ эрхүүд ─────────────────────
// Эдгээрийн аль нэгтэй УДИРДЛАГА хэзээ ч хаагдахгүй (системээ удирдах шаардлагатай).
// Зөвхөн энгийн АЖИЛТАН (тусгай эрхгүй) хаагдана.
//  - "*"                  → super-admin (систем түгжихээс сэргийлнэ)
//  - "quiz:manage"        → compliance тест удирдагч. org-admin роль үүнийг АВТОМАТААР
//                           авдаг (default-roles.ts) тул org-admin бас чөлөөлөгдөнө.
//  - "compliance:exempt"  → Q-21 тодорхой эрх (org-admin анхдагчаар авна; өмнөх
//                           organizations:update маркерыг орлосон — migration-аар шилжсэн).
// ЧУХАЛ: guarded layout болон sidebar collapse ХОЁУЛАА энэ ганц функцийг дуудна (тууштай).
const COMPLIANCE_EXEMPT_PERMS = ["quiz:manage", "compliance:exempt"] as const;

export function isComplianceExempt(permissions: string[]): boolean {
  return permissions.includes("*") || COMPLIANCE_EXEMPT_PERMS.some((p) => permissions.includes(p));
}

// ── checkComplianceGate — хандалт хаах шалгуур (гол — БОЛГООМЖТОЙ) ──
// Тухайн ажилтанд оногдсон, нийтлэгдсэн, тэнцэх эцсийн хугацаа нь ХЭТЭРСЭН,
// ТЭНЦЭЭГҮЙ (passed attempt байхгүй) compliance тест байгаа эсэхийг шалгана.
// Байвал систем хаагдсан → тухайн тестийг буцаана; үгүй бол null.
//
// БОЛГООМЖ:
//  - super-admin шалгалтыг ДУУДАГЧ (layout) хийнэ — энд super-admin-г хасахгүй.
//  - Хугацаа хэтрээгүй бол хаахгүй (lt(complianceDueAt, now)).
//  - try/catch → алдаа гарвал null (fail-safe: эргэлзвэл НЭЭХ, ажилтан ажиллана).
//  - React cache() — нэг хүсэлт дэх (app)/layout + (guarded)/layout давхар дуудалтыг нэгтгэнэ.
//
// Тайлбар: энэ нь "use server" файл БИШ (leave-guard.ts-тэй адил) — cache()-тэй хамт
// экспортлох боломжтой бөгөөд client-ээс дуудагдах server action болж ил гарахгүй.
export const checkComplianceGate = cache(async (
  userId: string,
  orgId: string,
): Promise<{ quizId: string; title: string } | null> => {
  try {
    const now = new Date();

    // Тухайн quiz-д тухайн хүн тэнцсэн (passed) attempt байгаа эсэх дэд асуулга
    const passedSub = db
      .select({ one: sql`1` })
      .from(quizAttempts)
      .where(and(
        eq(quizAttempts.quizId, quizzes.id),
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.organizationId, orgId),
        eq(quizAttempts.passed, true),
      ));

    const [row] = await db
      .select({ quizId: quizzes.id, title: quizzes.title })
      .from(quizTargets)
      .innerJoin(quizzes, eq(quizzes.id, quizTargets.quizId))
      .where(and(
        eq(quizTargets.userId, userId),
        eq(quizTargets.organizationId, orgId),
        eq(quizzes.organizationId, orgId),
        eq(quizzes.mode, "compliance"),
        eq(quizzes.status, "published"),
        isNotNull(quizzes.complianceDueAt),
        lt(quizzes.complianceDueAt, now),
        notExists(passedSub),
      ))
      .limit(1);

    return row ?? null;
  } catch (err) {
    // Q-26: fail-open, but never silently (QUIZ-007)
    console.error("[compliance-gate] check failed — access left open:", err);
    return null; // fail-safe: эргэлзвэл НЭЭХ
  }
});
