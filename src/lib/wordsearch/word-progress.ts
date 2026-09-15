// Үг бүрийг НИЙТ хэдэн оролцогч (participant) тааснаа харуулах "хамтын явц" — тоглох
// хуудасны үгсийн жагсаалтын буланд badge (жишээ "3/8") болгон харуулна. Тоглогч бүр ӨӨР
// ӨӨРИЙН attempt+found_words мөртэй тул нэг placementId-г ХЭД ХЭДЭН тоглогч тус тусдаа
// олно — тиймээс DISTINCT attempt_id-аар тоолно (нэг тоглогч ижил үгийг 2 дахин зурсан ч
// нэг л удаа тоологдоно, findWord-ийн found_words UNIQUE(attempt_id,placement_id)-тэй нийцнэ).

import { db } from "@/db";
import { eq, and, sql } from "drizzle-orm";
import { wordsearchAttempts, wordsearchFoundWords, wordsearchParticipants } from "@/db/schema/wordsearch";

export type WordSearchWordProgress = {
  /** Тухайн puzzle-д нэгдсэн (wordsearch_participants) нийт хэрэглэгчийн тоо — badge-ийн хуваарь. */
  participantCount: number;
  /** placementId → тухайн үгийг олсон ӨӨР ӨӨР тоглогчийн (attempt) тоо. */
  counts: Record<string, number>;
};

export async function getWordSearchWordProgress(orgId: string, puzzleId: string): Promise<WordSearchWordProgress> {
  const [[participantRow], rows] = await Promise.all([
    db
      .select({ n: sql<number>`count(*)::int` })
      .from(wordsearchParticipants)
      .where(and(eq(wordsearchParticipants.puzzleId, puzzleId), eq(wordsearchParticipants.organizationId, orgId))),
    db
      .select({
        placementId: wordsearchFoundWords.placementId,
        n: sql<number>`count(DISTINCT ${wordsearchFoundWords.attemptId})::int`,
      })
      .from(wordsearchFoundWords)
      .innerJoin(wordsearchAttempts, eq(wordsearchAttempts.id, wordsearchFoundWords.attemptId))
      .where(and(
        eq(wordsearchAttempts.puzzleId, puzzleId),
        eq(wordsearchAttempts.organizationId, orgId),
        eq(wordsearchFoundWords.organizationId, orgId),
      ))
      .groupBy(wordsearchFoundWords.placementId),
  ]);

  const counts: Record<string, number> = {};
  for (const r of rows) counts[r.placementId] = r.n;

  return { participantCount: participantRow?.n ?? 0, counts };
}
