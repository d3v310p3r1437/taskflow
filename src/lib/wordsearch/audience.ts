// Word Search targeting resolution — src/lib/crossword/audience.ts-тэй ЯГ ИЖИЛ зарчим:
// динамик "all" + snapshot users (units/positions/users).
//
// wordsearch_targets нь зөвхөн audienceType != "all" үед бөглөгддөг snapshot
// (wordsearch.ts:createPuzzle). audienceType="all" бол ЭНЭ хүснэгтэд ер нь мөр
// байхгүй тул ДИНАМИКААР (org-ийн бүх идэвхтэй хэрэглэгч) тооцоолно — шинэ ажилтан ч
// шууд харах/тоглох боломжтой болно (snapshot-ын хуучирдаг асуудлаас сэргийлнэ).

import { db } from "@/db";
import { eq, and } from "drizzle-orm";
import { wordsearchTargets } from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";

/** Тухайн wordsearch puzzle-д оногдох хэрэглэгчийн ID-ууд. */
export async function getWordSearchAudienceUserIds(
  orgId: string,
  puzzleId: string,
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
    .select({ userId: wordsearchTargets.userId })
    .from(wordsearchTargets)
    .where(and(eq(wordsearchTargets.puzzleId, puzzleId), eq(wordsearchTargets.organizationId, orgId)));
  return rows.map((r) => r.userId);
}

/** Хэрэглэгч тухайн puzzle-д оногдсон эсэх (тоглуулах/жагсаалтад харуулах шалгалт). */
export async function isWordSearchAudienceMember(
  orgId: string,
  puzzleId: string,
  userId: string,
  audienceType: string,
): Promise<boolean> {
  if (audienceType === "all") return true;
  const [row] = await db
    .select({ id: wordsearchTargets.id })
    .from(wordsearchTargets)
    .where(and(
      eq(wordsearchTargets.puzzleId, puzzleId),
      eq(wordsearchTargets.userId, userId),
      eq(wordsearchTargets.organizationId, orgId),
    ))
    .limit(1);
  return !!row;
}
