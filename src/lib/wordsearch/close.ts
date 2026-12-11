// Shared «close the puzzle» core — used by the admin's closeWordSearch action and, in race mode
// (RM-08), by findWord once every word has been claimed. Keeps one claim (published → closed,
// conditional UPDATE) + one batch finalize of the in-progress attempts, so a manual close and an
// automatic one can race safely: exactly one of them wins, the other sees `closed: false`.

import { db } from "@/db";
import { and, eq, sql } from "drizzle-orm";
import { wordsearchAttempts, wordsearchFoundWords, wordsearchPlacements, wordsearchPuzzles } from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { writeAuditLog } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { formatShortName } from "@/lib/utils/format-short-name";
import { wordsearchEmitter } from "./emitter";
import { getWordSearchLiveLeaderboardRows } from "./live-leaderboard";
import { computeWordSearchScoreForMode, type WordSearchModeValue } from "./scoring";

export type WordSearchCloseReason = "manual" | "all_claimed";

export type WordSearchCloseResult =
  | { closed: true; autoFinishedCount: number }
  | { closed: false };

export async function closeWordSearchPuzzle(params: {
  orgId: string;
  puzzleId: string;
  title: string;
  mode: WordSearchModeValue;
  actor: { id: string; name: string | null };
  reason: WordSearchCloseReason;
}): Promise<WordSearchCloseResult> {
  const { orgId, puzzleId, title, mode, actor, reason } = params;

  const result = await db.transaction(async (tx) => {
    const closedRows = await tx.update(wordsearchPuzzles)
      .set({ status: "closed", updatedAt: new Date() })
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId), eq(wordsearchPuzzles.status, "published")))
      .returning({ id: wordsearchPuzzles.id });
    if (closedRows.length === 0) return null;

    // Taken after the claim so time spent waiting for the lock is not counted as play time.
    const now = new Date();
    const activeAttempts = await tx
      .select({
        id: wordsearchAttempts.id, startedAt: wordsearchAttempts.startedAt,
        foundWordsCount: wordsearchAttempts.foundWordsCount, totalWordsCount: wordsearchAttempts.totalWordsCount,
      })
      .from(wordsearchAttempts)
      .where(and(
        eq(wordsearchAttempts.puzzleId, puzzleId),
        eq(wordsearchAttempts.organizationId, orgId),
        eq(wordsearchAttempts.status, "in_progress"),
      ))
      // Lock before reading found_words_count: a findWord holding the row commits its +1 first,
      // so the score below is computed from the final count (else the last word is lost).
      .for("update");
    if (activeAttempts.length === 0) return [] as { id: string; userId: string }[];

    const valuesSql = sql.join(
      activeAttempts.map((a) => {
        const elapsedSeconds = Math.max(0, (now.getTime() - a.startedAt.getTime()) / 1000);
        const { score } = computeWordSearchScoreForMode(mode, {
          foundWordsCount: a.foundWordsCount, totalWordsCount: a.totalWordsCount, elapsedSeconds,
        });
        return sql`(${a.id}::uuid, ${score}::int)`;
      }),
      sql`, `,
    );
    // One UPDATE … FROM (VALUES): an attempt the player submitted meanwhile no longer matches
    // status = 'in_progress' and is left alone.
    const claimedRes = await tx.execute(sql`
      UPDATE wordsearch_attempts AS wa
      SET status = 'submitted', submitted_at = ${now.toISOString()}::timestamptz, auto_finished = true, score = v.score
      FROM (VALUES ${valuesSql}) AS v(id, score)
      WHERE wa.id = v.id AND wa.organization_id = ${orgId} AND wa.status = 'in_progress'
      RETURNING wa.id AS id, wa.user_id AS "userId"
    `);
    return claimedRes as unknown as { id: string; userId: string }[];
  });

  if (result === null) return { closed: false };

  const allClaimed = reason === "all_claimed";
  void writeAuditLog({
    organizationId: orgId,
    actorUserId: allClaimed ? null : actor.id,
    actorName: allClaimed ? "Систем" : actor.name,
    action: "wordsearch_puzzle.closed",
    targetType: "wordsearch_puzzle",
    targetId: puzzleId,
    targetLabel: title,
    summary: allClaimed
      ? `"${title}" уралдаант үг олдогийн бүх үг авагдсан тул автоматаар хаагдлаа. ${result.length} оролдлогыг дуусгав.`
      : `"${title}" үг олдог хаагдлаа. ${result.length} идэвхтэй оролдлогыг автоматаар дуусгаж, оноог тооцов.`,
  });

  // Every open play page moves to its result (the score is final now).
  wordsearchEmitter.emitToPuzzle(puzzleId, { type: "closed", reason });

  if (result.length > 0) {
    void (async () => {
      await Promise.all(
        result.map(({ id: attemptId, userId }) =>
          notify({
            organizationId: orgId,
            userId,
            actorId: actor.id,
            type: "wordsearch",
            title: allClaimed ? "Уралдаан дууслаа" : "Оролдлого автоматаар дуусгагдлаа",
            body: allClaimed
              ? `"${title}" уралдаант үг олдогийн бүх үг авагдлаа. Эцсийн эрэмбээ харна уу.`
              : `"${title}" үг олдог хаагдсан тул одоо хүртэл олсон үгээр оноо автоматаар тогтлоо.`,
            link: `/wordsearch/attempts/${attemptId}`,
          }),
        ),
      );
    })().catch((err) => console.error("wordsearch close notify алдаа:", err));

    void (async () => {
      const rows = await getWordSearchLiveLeaderboardRows(orgId, puzzleId);
      wordsearchEmitter.emitToPuzzle(puzzleId, { type: "leaderboard", rows });
    })().catch((err) => console.error("wordsearch close leaderboard broadcast алдаа:", err));
  }

  return { closed: true, autoFinishedCount: result.length };
}

// ── RM-08: race claims ────────────────────────────────────────────

export type WordSearchRaceClaim = {
  placementId: string;
  word: string;
  startRow: number;
  startCol: number;
  dr: number;
  dc: number;
  userId: string;
  name: string;
};

/** Every word already taken in a race puzzle, with who took it (shown on everyone's grid). */
export async function getWordSearchRaceClaims(orgId: string, puzzleId: string, placementId?: string): Promise<WordSearchRaceClaim[]> {
  const rows = await db
    .select({
      placementId: wordsearchPlacements.id,
      word: wordsearchPlacements.word,
      startRow: wordsearchPlacements.startRow,
      startCol: wordsearchPlacements.startCol,
      dr: wordsearchPlacements.dr,
      dc: wordsearchPlacements.dc,
      userId: wordsearchAttempts.userId,
      lastName: users.lastName,
      firstName: users.firstName,
    })
    .from(wordsearchFoundWords)
    .innerJoin(wordsearchPlacements, eq(wordsearchPlacements.id, wordsearchFoundWords.placementId))
    .innerJoin(wordsearchAttempts, eq(wordsearchAttempts.id, wordsearchFoundWords.attemptId))
    .innerJoin(users, and(eq(users.id, wordsearchAttempts.userId), eq(users.organizationId, orgId)))
    .where(and(
      eq(wordsearchPlacements.puzzleId, puzzleId),
      eq(wordsearchPlacements.organizationId, orgId),
      eq(wordsearchFoundWords.organizationId, orgId),
      eq(wordsearchFoundWords.raceClaim, true),
      placementId ? eq(wordsearchFoundWords.placementId, placementId) : undefined,
    ));
  return rows.map((r) => ({
    placementId: r.placementId, word: r.word,
    startRow: r.startRow ?? 0, startCol: r.startCol ?? 0, dr: r.dr ?? 0, dc: r.dc ?? 0,
    userId: r.userId, name: formatShortName(r.lastName, r.firstName),
  }));
}
