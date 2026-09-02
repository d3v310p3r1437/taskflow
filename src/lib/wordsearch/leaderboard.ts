// Тухайн НЭГ puzzle-ийн бүх дуусгасан (submitted) оролдлогыг оноогоор (буурахаар), тэнцвэл
// хугацаагаар (багасгаараар — хурдан давуу) эрэмбэлнэ. src/lib/crossword/leaderboard.ts-тэй
// ижил зарчим, ГЭХДЭЭ found_words-тэй JOIN хийх ШААРДЛАГАГҮЙ — findWord дуудагдах бүрд
// wordsearch_attempts.found_words_count шууд шинэчлэгддэг тул attempt мөр дээрх утга аль
// хэдийн үнэн зөв (crossword-ийн crossword_answers-аас тоолох шаардлагагүй, хялбар).

import { db } from "@/db";
import { eq, and } from "drizzle-orm";
import { wordsearchAttempts } from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";

export type WordSearchLeaderboardRow = {
  userId:          string;
  lastName:        string;
  firstName:       string;
  avatarUrl:       string | null;
  score:           number;
  foundWordsCount: number;
  totalWordsCount: number;
  elapsedSeconds:  number;
  submittedAt:     Date;
};

export async function getWordSearchLeaderboardRows(orgId: string, puzzleId: string): Promise<WordSearchLeaderboardRow[]> {
  const rows = await db
    .select({
      userId:          wordsearchAttempts.userId,
      lastName:        users.lastName,
      firstName:       users.firstName,
      avatarUrl:       users.avatarUrl,
      score:           wordsearchAttempts.score,
      foundWordsCount: wordsearchAttempts.foundWordsCount,
      totalWordsCount: wordsearchAttempts.totalWordsCount,
      startedAt:       wordsearchAttempts.startedAt,
      submittedAt:     wordsearchAttempts.submittedAt,
    })
    .from(wordsearchAttempts)
    .innerJoin(users, and(eq(users.id, wordsearchAttempts.userId), eq(users.organizationId, orgId)))
    .where(and(
      eq(wordsearchAttempts.puzzleId, puzzleId),
      eq(wordsearchAttempts.organizationId, orgId),
      eq(wordsearchAttempts.status, "submitted"),
    ));

  return rows
    .map((r) => ({
      userId: r.userId, lastName: r.lastName, firstName: r.firstName, avatarUrl: r.avatarUrl,
      score: r.score, foundWordsCount: r.foundWordsCount, totalWordsCount: r.totalWordsCount,
      elapsedSeconds: r.submittedAt ? Math.max(0, Math.round((r.submittedAt.getTime() - r.startedAt.getTime()) / 1000)) : 0,
      submittedAt: r.submittedAt ?? r.startedAt,
    }))
    .sort((a, b) => b.score - a.score || a.elapsedSeconds - b.elapsedSeconds);
}
