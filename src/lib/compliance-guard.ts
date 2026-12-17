import { cache } from "react";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/db";
import { quizAttempts } from "@/db/schema/quiz";
import { getUserComplianceQuizzes } from "@/lib/quiz/compliance-audience";
import { getCompositionShortfalls } from "@/lib/quiz/feasibility";
import { getOrgModules } from "@/lib/modules/state";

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
//  - RM-23: байгууллагад `quiz` модуль унтраалттай бол хэзээ ч хаахгүй (null) — тест өгөх
//    боломжгүй тул түгжих нь ажилтныг системээс бүрэн хасна. ЦОРЫН ГАНЦ эх сурвалж: (app)/layout,
//    (guarded)/layout, server action-ийн gate (rbac gateKindOf) бүгд энэ функцийг дууддаг.
//  - super-admin шалгалтыг ДУУДАГЧ (layout) хийнэ — энд super-admin-г хасахгүй.
//  - Хувь хүний хугацаа хэтрээгүй бол хаахгүй (QUIZ-008: max(тестийн хугацаа, ажилд орсон + N)).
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
    if (!(await getOrgModules(orgId)).has("quiz")) return null; // RM-23: quiz унтраалттай

    const now = new Date();

    // QUIZ-008 / Q-32: аудитори динамик, хугацаа хувь хүнээр (ажилд орсон өдөр + N хоног).
    let overdue = (await getUserComplianceQuizzes(userId, orgId, now))
      .filter((q) => q.dueAt != null && q.dueAt < now);
    if (overdue.length === 0) return null;
    // QUIZ-009: найрлага нь дутуу (асуулт идэвхгүй болсон/устсан) тестээр хэзээ ч тэнцэх боломжгүй тул
    // хаахгүй — эс бол ажилтан системээс бүрэн түгжигдэнэ. Удирдлагад анхааруулах log үлдээнэ.
    const short = new Set((await getCompositionShortfalls(orgId)).map((s) => s.quizId));
    if (short.size > 0) {
      for (const q of overdue) if (short.has(q.id)) console.warn(`[compliance-gate] quiz ${q.id} has a short composition — not locking`);
      overdue = overdue.filter((q) => !short.has(q.id));
      if (overdue.length === 0) return null;
    }

    const passed = await db
      .select({ quizId: quizAttempts.quizId })
      .from(quizAttempts)
      .where(and(
        inArray(quizAttempts.quizId, overdue.map((q) => q.id)),
        eq(quizAttempts.userId, userId),
        eq(quizAttempts.organizationId, orgId),
        eq(quizAttempts.passed, true),
      ));
    const passedIds = new Set(passed.map((p) => p.quizId));
    const row = overdue.find((q) => !passedIds.has(q.id));
    return row ? { quizId: row.id, title: row.title } : null;
  } catch (err) {
    // Q-26: fail-open, but never silently (QUIZ-007)
    console.error("[compliance-gate] check failed — access left open:", err);
    return null; // fail-safe: эргэлзвэл НЭЭХ
  }
});
