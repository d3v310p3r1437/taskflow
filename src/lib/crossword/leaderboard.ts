// Тухайн НЭГ crossword-ийн бүх дуусгасан (submitted) оролдлогыг оноогоор (буурахаар),
// тэнцвэл хугацаагаар (багасгаараар — хурдан давуу) эрэмбэлнэ. Эрхийн шалгалтГҮЙ цэвэр
// query функц — дуудагч тал (admin тайлан, тоглогчийн үр дүнгийн хуудас) өөрсдөө эрхээ
// шалгаад дуудна. Хоёр газарт ижил query-г давхардуулахгүй байх зорилготой.

import { db } from "@/db";
import { eq, and, sql } from "drizzle-orm";
import { crosswordAttempts, crosswordAnswers } from "@/db/schema/crossword";
import { users } from "@/db/schema/users";

export type CrosswordLeaderboardRow = {
  userId:              string;
  lastName:            string;
  firstName:           string;
  avatarUrl:           string | null;
  score:               number;
  correctLettersCount: number;
  totalLettersCount:   number;
  /** Тухайн хүний энэ оролдлого дахь зөв таасан ҮГИЙН тоо (crossword_answers-аас). */
  correctWordsCount:   number;
  /** Тухайн crossword-д таах ёстой нийт ҮГИЙН тоо. */
  totalWordsCount:     number;
  elapsedSeconds:      number;
  submittedAt:         Date;
};

export async function getCrosswordLeaderboardRows(orgId: string, crosswordId: string): Promise<CrosswordLeaderboardRow[]> {
  const rows = await db
    .select({
      userId:              crosswordAttempts.userId,
      lastName:            users.lastName,
      firstName:           users.firstName,
      avatarUrl:           users.avatarUrl,
      score:               crosswordAttempts.score,
      correctLettersCount: crosswordAttempts.correctLettersCount,
      totalLettersCount:   crosswordAttempts.totalLettersCount,
      correctWordsCount:   sql<number>`COUNT(${crosswordAnswers.id}) FILTER (WHERE ${crosswordAnswers.isCorrect})::int`,
      totalWordsCount:     sql<number>`COUNT(${crosswordAnswers.id})::int`,
      startedAt:           crosswordAttempts.startedAt,
      submittedAt:         crosswordAttempts.submittedAt,
    })
    .from(crosswordAttempts)
    .innerJoin(users, and(eq(users.id, crosswordAttempts.userId), eq(users.organizationId, orgId)))
    .leftJoin(crosswordAnswers, eq(crosswordAnswers.attemptId, crosswordAttempts.id))
    .where(and(
      eq(crosswordAttempts.crosswordId, crosswordId),
      eq(crosswordAttempts.organizationId, orgId),
      eq(crosswordAttempts.status, "submitted"),
    ))
    .groupBy(
      crosswordAttempts.id, crosswordAttempts.userId, users.lastName, users.firstName, users.avatarUrl,
      crosswordAttempts.score, crosswordAttempts.correctLettersCount, crosswordAttempts.totalLettersCount,
      crosswordAttempts.startedAt, crosswordAttempts.submittedAt,
    );

  return rows
    .map((r) => ({
      userId: r.userId, lastName: r.lastName, firstName: r.firstName, avatarUrl: r.avatarUrl,
      score: r.score, correctLettersCount: r.correctLettersCount, totalLettersCount: r.totalLettersCount,
      correctWordsCount: r.correctWordsCount, totalWordsCount: r.totalWordsCount,
      elapsedSeconds: r.submittedAt ? Math.max(0, Math.round((r.submittedAt.getTime() - r.startedAt.getTime()) / 1000)) : 0,
      submittedAt: r.submittedAt ?? r.startedAt,
    }))
    .sort((a, b) => b.score - a.score || a.elapsedSeconds - b.elapsedSeconds);
}
