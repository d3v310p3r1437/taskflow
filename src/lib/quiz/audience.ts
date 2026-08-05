// Quiz targeting resolution — динамик "all" + snapshot units/positions/users.
//
// quiz_targets нь тест үүсгэх мөчийн snapshot тул ДАРАА нэмэгдсэн хэрэглэгч түүнд байхгүй.
// audienceType="all" тестүүдийг унших/нэгдэх үед ДИНАМИКААР (org-ийн бүх идэвхтэй хэрэглэгч)
// тооцоолж, шинэ ажилтан ч лоббиг харах/нэгдэх боломжтой болгоно. Бусад audience
// (units/positions/users) хэвээр snapshot-оор ажиллана — түүхий сонголт хадгалагдаагүй тул.

import { db } from "@/db";
import { eq, and } from "drizzle-orm";
import { quizTargets } from "@/db/schema/quiz";
import { users } from "@/db/schema/users";

/** Тухайн тестэд оногдох хэрэглэгчийн ID-ууд (мэдэгдэл илгээх, жагсаалт гаргахад). */
export async function getQuizAudienceUserIds(
  orgId: string,
  quizId: string,
  audienceType: string,
): Promise<string[]> {
  if (audienceType === "all") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)));
    return rows.map((r) => r.id);
  }
  const rows = await db
    .select({ userId: quizTargets.userId })
    .from(quizTargets)
    .where(and(eq(quizTargets.quizId, quizId), eq(quizTargets.organizationId, orgId)));
  return rows.map((r) => r.userId);
}

/** Хэрэглэгч тухайн тестэд оногдсон эсэх (нэгдэхийг зөвшөөрөх шалгалт). */
export async function isQuizAudienceMember(
  orgId: string,
  quizId: string,
  userId: string,
  audienceType: string,
): Promise<boolean> {
  // "all" — org-ийн аль ч (нэвтэрсэн тул идэвхтэй) хэрэглэгч. Динамик тул шинэ ажилтан ч орно.
  if (audienceType === "all") return true;
  const [row] = await db
    .select({ id: quizTargets.id })
    .from(quizTargets)
    .where(and(
      eq(quizTargets.quizId, quizId),
      eq(quizTargets.userId, userId),
      eq(quizTargets.organizationId, orgId),
    ))
    .limit(1);
  return !!row;
}
