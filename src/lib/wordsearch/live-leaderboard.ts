// Тоглолтын ЯВЦАД зориулсан realtime leaderboard — src/lib/wordsearch/leaderboard.ts-ээс
// ялгаатай нь ЗӨВХӨН "submitted" биш, "in_progress" мөрийг Ч оролцуулна (тоглогч бусдын
// явцыг тоглож байхдаа шууд харна). in_progress мөрийн оноог submitWordSearchAttempt-тэй
// ЯГ ИЖИЛ томьёогоор (computeWordSearchScore, elapsedSeconds=одоо-эхэлсэн) урьдчилан
// (provisional) тооцно — Дуусгах дарахад дүн тасралтгүй нийцнэ (гэнэт өөрчлөгдөхгүй).

import { db } from "@/db";
import { eq, and, inArray } from "drizzle-orm";
import { wordsearchAttempts } from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { computeWordSearchScore } from "./scoring";

export type WordSearchLiveLeaderboardRow = {
  userId:          string;
  name:            string;
  avatarUrl:       string | null;
  score:           number;
  foundWordsCount: number;
  totalWordsCount: number;
};

export async function getWordSearchLiveLeaderboardRows(orgId: string, puzzleId: string): Promise<WordSearchLiveLeaderboardRow[]> {
  const rows = await db
    .select({
      userId:          wordsearchAttempts.userId,
      lastName:        users.lastName,
      firstName:       users.firstName,
      avatarUrl:       users.avatarUrl,
      status:          wordsearchAttempts.status,
      score:           wordsearchAttempts.score,
      startedAt:       wordsearchAttempts.startedAt,
      foundWordsCount: wordsearchAttempts.foundWordsCount,
      totalWordsCount: wordsearchAttempts.totalWordsCount,
    })
    .from(wordsearchAttempts)
    .innerJoin(users, and(eq(users.id, wordsearchAttempts.userId), eq(users.organizationId, orgId)))
    .where(and(
      eq(wordsearchAttempts.puzzleId, puzzleId),
      eq(wordsearchAttempts.organizationId, orgId),
      inArray(wordsearchAttempts.status, ["in_progress", "submitted"]),
    ));

  const now = Date.now();

  return rows
    .map((r) => {
      const score = r.status === "submitted"
        ? r.score
        : computeWordSearchScore({
            foundWordsCount: r.foundWordsCount,
            totalWordsCount: r.totalWordsCount,
            elapsedSeconds: Math.max(0, (now - r.startedAt.getTime()) / 1000),
          }).score;
      return {
        userId: r.userId,
        name: `${r.lastName} ${r.firstName}`,
        avatarUrl: r.avatarUrl,
        score,
        foundWordsCount: r.foundWordsCount,
        totalWordsCount: r.totalWordsCount,
        startedAt: r.startedAt,
      };
    })
    .sort((a, b) =>
      b.score - a.score ||
      b.foundWordsCount - a.foundWordsCount ||
      a.startedAt.getTime() - b.startedAt.getTime(),
    )
    .map(({ startedAt: _startedAt, ...row }) => row);
}
