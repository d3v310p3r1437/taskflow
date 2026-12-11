// Тоглолтын ЯВЦАД зориулсан realtime leaderboard — src/lib/wordsearch/leaderboard.ts-ээс
// ялгаатай нь ЗӨВХӨН "submitted" биш, "in_progress" мөрийг Ч оролцуулна (тоглогч бусдын
// явцыг тоглож байхдаа шууд харна). in_progress мөрийн оноог submitWordSearchAttempt-тэй
// ЯГ ИЖИЛ томьёогоор (computeWordSearchScore, elapsedSeconds=одоо-эхэлсэн) урьдчилан
// (provisional) тооцно — Дуусгах дарахад дүн тасралтгүй нийцнэ (гэнэт өөрчлөгдөхгүй).

import { db } from "@/db";
import { eq, and, inArray, sql } from "drizzle-orm";
import { wordsearchAttempts, wordsearchPuzzles, normalizeWordSearchMode } from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { compareWordSearchRows, computeWordSearchScoreForMode, type WordSearchModeValue } from "./scoring";

export type WordSearchLiveLeaderboardRow = {
  userId:          string;
  name:            string;
  avatarUrl:       string | null;
  score:           number;
  foundWordsCount: number;
  totalWordsCount: number;
  /** in_progress мөрд "одоог хүртэл" (live-ээр өсдөг), submitted мөрд эцсийн зарцуулсан хугацаа. */
  elapsedSeconds:  number;
  /** RM-14: the player pressed «Дуусгах» (or the puzzle was closed) — the score is final. */
  finished:        boolean;
  /** RM-08: epoch ms of the last find (race tie-break); null = nothing found yet. */
  lastFoundAt:     number | null;
};

/** RM-08: the puzzle's mode decides the score formula and the tie-break. */
export async function getWordSearchPuzzleMode(orgId: string, puzzleId: string): Promise<WordSearchModeValue> {
  const [p] = await db.select({ mode: wordsearchPuzzles.mode }).from(wordsearchPuzzles)
    .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId))).limit(1);
  return normalizeWordSearchMode(p?.mode);
}

export async function getWordSearchLiveLeaderboardRows(orgId: string, puzzleId: string): Promise<WordSearchLiveLeaderboardRow[]> {
  const mode = await getWordSearchPuzzleMode(orgId, puzzleId);
  const rows = await db
    .select({
      userId:          wordsearchAttempts.userId,
      lastName:        users.lastName,
      firstName:       users.firstName,
      avatarUrl:       users.avatarUrl,
      status:          wordsearchAttempts.status,
      score:           wordsearchAttempts.score,
      startedAt:       wordsearchAttempts.startedAt,
      submittedAt:     wordsearchAttempts.submittedAt,
      foundWordsCount: wordsearchAttempts.foundWordsCount,
      totalWordsCount: wordsearchAttempts.totalWordsCount,
      // RM-08: race tie-break — when this player claimed their last word.
      lastFoundAt:     sql<Date | null>`(SELECT max(f.found_at) FROM wordsearch_found_words f WHERE f.attempt_id = ${wordsearchAttempts.id})`,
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
      // leaderboard.ts (эцсийн тайлан)-той ИЖИЛ tie-break семантик: "эрт эхэлсэн" биш
      // "хурдан дуусгасан" (бага elapsed) нь давуу — эс бол live/эцсийн эрэмбэ зөрнө.
      // Math.round ЗААВАЛ — эс бол sub-second бутархай (жишээ 3.456) formatMinSec-д
      // "3.456"-аар харагдана (leaderboard.ts:49-ийн адил Math.round-той нийцүүлэв).
      const elapsedSeconds = Math.round(Math.max(0, ((r.submittedAt ?? new Date(now)).getTime() - r.startedAt.getTime()) / 1000));
      const score = r.status === "submitted"
        ? r.score
        : computeWordSearchScoreForMode(mode, {
            foundWordsCount: r.foundWordsCount,
            totalWordsCount: r.totalWordsCount,
            elapsedSeconds,
          }).score;
      return {
        userId: r.userId,
        name: `${r.lastName} ${r.firstName}`,
        avatarUrl: r.avatarUrl,
        score,
        foundWordsCount: r.foundWordsCount,
        totalWordsCount: r.totalWordsCount,
        elapsedSeconds,
        finished: r.status === "submitted",
        lastFoundAt: r.lastFoundAt ? new Date(r.lastFoundAt).getTime() : null,
      };
    })
    .sort((a, b) => compareWordSearchRows(mode, a, b));
}
