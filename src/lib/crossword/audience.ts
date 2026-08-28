// Crossword targeting resolution — src/lib/quiz/audience.ts-тэй ЯГ ИЖИЛ зарчим:
// динамик "all" + snapshot users (units/positions/users).
//
// crossword_targets нь зөвхөн audienceType != "all" үед бөглөгддөг snapshot
// (crossword.ts:createCrossword). audienceType="all" бол ЭНЭ хүснэгтэд ер нь мөр
// байхгүй тул ДИНАМИКААР (org-ийн бүх идэвхтэй хэрэглэгч) тооцоолно — шинэ ажилтан ч
// шууд харах/тоглох боломжтой болно (snapshot-ын хуучирдаг асуудлаас сэргийлнэ).

import { db } from "@/db";
import { eq, and } from "drizzle-orm";
import { crosswordTargets } from "@/db/schema/crossword";
import { users } from "@/db/schema/users";

/** Тухайн crossword-д оногдох хэрэглэгчийн ID-ууд. */
export async function getCrosswordAudienceUserIds(
  orgId: string,
  crosswordId: string,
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
    .select({ userId: crosswordTargets.userId })
    .from(crosswordTargets)
    .where(and(eq(crosswordTargets.crosswordId, crosswordId), eq(crosswordTargets.organizationId, orgId)));
  return rows.map((r) => r.userId);
}

/** Хэрэглэгч тухайн crossword-д оногдсон эсэх (тоглуулах/жагсаалтад харуулах шалгалт). */
export async function isCrosswordAudienceMember(
  orgId: string,
  crosswordId: string,
  userId: string,
  audienceType: string,
): Promise<boolean> {
  if (audienceType === "all") return true;
  const [row] = await db
    .select({ id: crosswordTargets.id })
    .from(crosswordTargets)
    .where(and(
      eq(crosswordTargets.crosswordId, crosswordId),
      eq(crosswordTargets.userId, userId),
      eq(crosswordTargets.organizationId, orgId),
    ))
    .limit(1);
  return !!row;
}
