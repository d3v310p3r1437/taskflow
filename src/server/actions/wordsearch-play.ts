"use server";

import { createRateLimiter } from "@/lib/security/rate-limit";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq, and, or, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  wordsearchPuzzles, wordsearchPlacements, wordsearchAttempts, wordsearchParticipants, wordsearchFoundWords,
  wordsearchTargets, wordsearchSubmissions, normalizeWordSearchMode, normalizeWordSearchLanguage, normalizeWordSearchAudienceType, type WordSearchLanguage,
} from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { isWordSearchAudienceMember } from "@/lib/wordsearch/audience";
import { computeWordSearchPhase, type WordSearchPhase } from "@/lib/wordsearch/phase";
import { computeSelectionMatch } from "@/lib/wordsearch/grading";
import { computeWordSearchScoreForMode, type WordSearchModeValue } from "@/lib/wordsearch/scoring";
import { closeWordSearchPuzzle, getWordSearchRaceClaims, type WordSearchRaceClaim } from "@/lib/wordsearch/close";
import { formatShortName } from "@/lib/utils/format-short-name";
import { getWordSearchLiveLeaderboardRows } from "@/lib/wordsearch/live-leaderboard";
import { getWordSearchWordProgress } from "@/lib/wordsearch/word-progress";
import { isValidUuid } from "@/lib/wordsearch/util";
import { wordsearchEmitter } from "@/lib/wordsearch/emitter";
import { type ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

// startWordSearchAttempt-ийн шинэ attempt үүсгэх замд tx доторх FOR UPDATE дахин шалгалт
// унавал энэ алдаагаар transaction rollback хийгдэж, гадна catch нь Монгол мессежийг буцаана.
class WordSearchGuardError extends Error {
  constructor(message: string) { super(message); this.name = "WordSearchGuardError"; }
}

const MAX_GRID_INDEX = 29; // puzzleFormSchema-ийн gridRows/gridCols дээд хязгаар 30 (index 0..29)

const findWordInputSchema = z.object({
  attemptId: z.string().uuid(),
  startRow:  z.number().int().min(0).max(MAX_GRID_INDEX),
  startCol:  z.number().int().min(0).max(MAX_GRID_INDEX),
  endRow:    z.number().int().min(0).max(MAX_GRID_INDEX),
  endCol:    z.number().int().min(0).max(MAX_GRID_INDEX),
});

// ── Public types ───────────────────────────────────────────────

export type MyWordSearchItem = {
  id: string;
  title: string;
  gridRows: number;
  gridCols: number;
  language: WordSearchLanguage;
  mode: WordSearchModeValue;
  wordCount: number;
  status: "collecting" | "draft" | "published" | "closed";
  phase: WordSearchPhase;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  /** RM-10: words this user proposed while the puzzle is collecting. */
  collectionClosesAt: Date | null;
  mySubmittedCount: number;
  /** RM-10b: where the words come from, the per-participant limits and how the admin decided
   *  this user's words so far (shown live on the card). */
  wordSource: "bank" | "collect";
  collectMinWords: number;
  collectMaxWords: number;
  mySubmissions: { approved: number; pending: number; rejected: number };
  isJoined: boolean;
  participantCount: number;
  participantNames: string[];
  myStatus: "not_started" | "in_progress" | "submitted";
  myAttemptId: string | null;
  myScore: number | null;
};

export type PlayWord = {
  placementId: string;
  word: string;
};

// Аль хэдийн олдсон үгийн координат — ЭНЭ хэсэгт л координат илгээнэ (тухайн үг аль хэдийн
// шийдэгдсэн тул ил гарсан ч cheat-ийн ач холбогдолгүй) — reload хийхэд явцаа сэргээхэд
// ашиглана (getWordSearchAttemptResult-той адил зарчим, зөвхөн "олдсон" дэд хэсэгт нь).
export type PlayFoundWord = {
  placementId: string;
  word: string;
  startRow: number;
  startCol: number;
  dr: number;
  dc: number;
};

export type PlayGrid = {
  attemptId: string;
  puzzleId: string;
  title: string;
  gridRows: number;
  gridCols: number;
  gridLetters: string[][];
  words: PlayWord[];
  foundWords: PlayFoundWord[];
  /** RM-08: "race" — a word belongs to whoever finds it first. */
  mode: WordSearchModeValue;
  /** RM-08: words other players already took (race mode only; empty otherwise). */
  claims: WordSearchRaceClaim[];
};

export type WordSearchAttemptResult = {
  attemptId: string;
  puzzleId: string;
  title: string;
  gridRows: number;
  gridCols: number;
  gridLetters: string[][];
  startedAt: Date;
  submittedAt: Date | null;
  score: number;
  foundWordsCount: number;
  totalWordsCount: number;
  mode: WordSearchModeValue;
  words: {
    placementId: string;
    word: string;
    startRow: number;
    startCol: number;
    dr: number;
    dc: number;
    found: boolean;
    /** RM-08 race mode: who took the word (null = nobody, or classic mode). */
    takenBy: string | null;
    /** RM-08: false = position withheld (race still open, word not taken yet). */
    revealed: boolean;
  }[];
};

export type WordSearchAttemptLeaderboardEntry = {
  userId:          string;
  name:            string;
  avatarUrl:       string | null;
  score:           number;
  foundWordsCount: number;
  totalWordsCount: number;
  elapsedSeconds:  number;
  rank:            number;
  isMe:            boolean;
};

// ── getMyWordSearches ──────────────────────────────────────────────
// crossword-ийн getMyCrosswords-той ЯГ ижил targeting scoping (org-ийн бүх "published"
// puzzle-аас "all" audience-тай эсвэл wordsearch_targets snapshot-д орсон мөрийг л
// үлдээнэ). Өөрийн attempt-тэй бол status-аас үл хамааран ч харагдана ("орох цэгээ
// хэзээ ч алдахгүй" зарчим).

export async function getMyWordSearches(): Promise<ActionResult<MyWordSearchItem[]>> {
  try {
    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const myAttempts = await db
      .select({
        puzzleId: wordsearchAttempts.puzzleId,
        id:       wordsearchAttempts.id,
        status:   wordsearchAttempts.status,
        score:    wordsearchAttempts.score,
      })
      .from(wordsearchAttempts)
      .where(and(eq(wordsearchAttempts.organizationId, orgId), eq(wordsearchAttempts.userId, userId)));
    const attemptMap = new Map(myAttempts.map((a) => [a.puzzleId, a]));
    const myAttemptPuzzleIds = myAttempts.map((a) => a.puzzleId);
    // RM-10b: puzzles this user joined — a collect puzzle stays on their list while the admin
    // prepares the grid (draft), and the creator who joined sees it even outside the audience.
    const myJoinedPuzzleIds = (await db
      .select({ puzzleId: wordsearchParticipants.puzzleId })
      .from(wordsearchParticipants)
      .where(and(eq(wordsearchParticipants.organizationId, orgId), eq(wordsearchParticipants.userId, userId)))
    ).map((p) => p.puzzleId);
    const joinedSet = new Set(myJoinedPuzzleIds);

    const allRows = await db
      .select({
        id: wordsearchPuzzles.id, title: wordsearchPuzzles.title,
        gridRows: wordsearchPuzzles.gridRows, gridCols: wordsearchPuzzles.gridCols,
        language: wordsearchPuzzles.language, status: wordsearchPuzzles.status, mode: wordsearchPuzzles.mode,
        audienceType: wordsearchPuzzles.audienceType,
        registrationOpensAt: wordsearchPuzzles.registrationOpensAt, registrationClosesAt: wordsearchPuzzles.registrationClosesAt,
        collectionClosesAt: wordsearchPuzzles.collectionClosesAt,
        wordSource: wordsearchPuzzles.wordSource,
        collectMinWords: wordsearchPuzzles.collectMinWords, collectMaxWords: wordsearchPuzzles.collectMaxWords,
      })
      .from(wordsearchPuzzles)
      .where(and(
        eq(wordsearchPuzzles.organizationId, orgId),
        or(
          eq(wordsearchPuzzles.status, "published"),
          eq(wordsearchPuzzles.status, "collecting"), // RM-10: audience submits words
          myAttemptPuzzleIds.length > 0 ? inArray(wordsearchPuzzles.id, myAttemptPuzzleIds) : sql`false`,
          myJoinedPuzzleIds.length > 0
            ? and(
                eq(wordsearchPuzzles.status, "draft"),
                eq(wordsearchPuzzles.wordSource, "collect"),
                inArray(wordsearchPuzzles.id, myJoinedPuzzleIds),
              )
            : sql`false`,
        ),
      ));

    if (allRows.length === 0) return { ok: true, data: [] };

    // "all" — dynamic, шалгах шаардлагагүй (org гишүүн бол харагдана). Бусад
    // audienceType-той puzzle-ыг wordsearch_targets snapshot-оор шүүнэ.
    const scopedIds = allRows.filter((r) => r.audienceType !== "all").map((r) => r.id);
    const myTargetedIds = scopedIds.length === 0
      ? new Set<string>()
      : new Set(
          (await db
            .select({ puzzleId: wordsearchTargets.puzzleId })
            .from(wordsearchTargets)
            .where(and(
              inArray(wordsearchTargets.puzzleId, scopedIds),
              eq(wordsearchTargets.userId, userId),
              eq(wordsearchTargets.organizationId, orgId),
            ))
          ).map((t) => t.puzzleId),
        );

    const rows = allRows.filter((r) => r.audienceType === "all" || myTargetedIds.has(r.id) || joinedSet.has(r.id));
    if (rows.length === 0) return { ok: true, data: [] };
    const puzzleIds = rows.map((r) => r.id);

    const counts = await db
      .select({
        puzzleId: wordsearchPlacements.puzzleId,
        wordCount: sql<number>`count(*) filter (where ${wordsearchPlacements.placed} = true)::int`,
      })
      .from(wordsearchPlacements)
      .where(and(inArray(wordsearchPlacements.puzzleId, puzzleIds), eq(wordsearchPlacements.organizationId, orgId)))
      .groupBy(wordsearchPlacements.puzzleId);
    const countMap = new Map(counts.map((c) => [c.puzzleId, c.wordCount]));

    const collectIds = rows.filter((r) => r.wordSource === "collect" && (r.status === "collecting" || r.status === "draft")).map((r) => r.id);
    const mySubmissionCounts = new Map<string, { approved: number; pending: number; rejected: number }>();
    if (collectIds.length > 0) {
      const subRows = await db
        .select({ puzzleId: wordsearchSubmissions.puzzleId, status: wordsearchSubmissions.status, n: sql<number>`count(*)::int` })
        .from(wordsearchSubmissions)
        .where(and(
          inArray(wordsearchSubmissions.puzzleId, collectIds),
          eq(wordsearchSubmissions.organizationId, orgId),
          eq(wordsearchSubmissions.userId, userId),
        ))
        .groupBy(wordsearchSubmissions.puzzleId, wordsearchSubmissions.status);
      for (const r of subRows) {
        const c = mySubmissionCounts.get(r.puzzleId) ?? { approved: 0, pending: 0, rejected: 0 };
        if (r.status === "approved" || r.status === "pending" || r.status === "rejected") c[r.status] += r.n;
        mySubmissionCounts.set(r.puzzleId, c);
      }
    }

    const participantRows = await db
      .select({
        puzzleId: wordsearchParticipants.puzzleId,
        userId: wordsearchParticipants.userId,
        lastName: users.lastName,
        firstName: users.firstName,
      })
      .from(wordsearchParticipants)
      .innerJoin(users, eq(wordsearchParticipants.userId, users.id))
      .where(and(inArray(wordsearchParticipants.puzzleId, puzzleIds), eq(wordsearchParticipants.organizationId, orgId)));
    const participantsByPuzzle = new Map<string, { userId: string; name: string }[]>();
    for (const p of participantRows) {
      const list = participantsByPuzzle.get(p.puzzleId) ?? [];
      list.push({ userId: p.userId, name: `${p.lastName} ${p.firstName}` });
      participantsByPuzzle.set(p.puzzleId, list);
    }

    return {
      ok: true,
      data: rows.map((r) => {
        const attempt = attemptMap.get(r.id);
        const participants = participantsByPuzzle.get(r.id) ?? [];
        return {
          id: r.id,
          title: r.title,
          gridRows: r.gridRows,
          gridCols: r.gridCols,
          language: normalizeWordSearchLanguage(r.language),
          mode: normalizeWordSearchMode(r.mode),
          wordCount: countMap.get(r.id) ?? 0,
          status: r.status as MyWordSearchItem["status"],
          phase: computeWordSearchPhase(r.status, r.registrationOpensAt, r.registrationClosesAt),
          registrationOpensAt: r.registrationOpensAt,
          registrationClosesAt: r.registrationClosesAt,
          collectionClosesAt: r.collectionClosesAt,
          mySubmittedCount: (() => {
            const c = mySubmissionCounts.get(r.id);
            return c ? c.approved + c.pending + c.rejected : 0;
          })(),
          wordSource: r.wordSource === "collect" ? "collect" as const : "bank" as const,
          collectMinWords: r.collectMinWords,
          collectMaxWords: r.collectMaxWords,
          mySubmissions: mySubmissionCounts.get(r.id) ?? { approved: 0, pending: 0, rejected: 0 },
          isJoined: participants.some((p) => p.userId === userId),
          participantCount: participants.length,
          // RM-10b: before the grid exists the joined people are the word senders — keep their
          // names off the client (authors are the admin's only).
          participantNames: r.status === "collecting" || r.status === "draft" ? [] : participants.map((p) => p.name),
          myStatus: attempt ? (attempt.status as "in_progress" | "submitted") : "not_started",
          myAttemptId: attempt?.id ?? null,
          myScore: attempt?.status === "submitted" ? attempt.score : null,
        };
      }),
    };
  } catch (err) {
    console.error("getMyWordSearches error:", err);
    return { ok: false, error: "Үг олдог татахад алдаа гарлаа." };
  }
}

// ── joinWordSearch ─────────────────────────────────────────────────
// Бүртгэлийн фазад "Нэгдэх" товчоор дуудагдана. crossword-ийн joinCrossword-той ижил
// isWordSearchAudienceMember шалгалттай — зорилтот хүрээнд ороогүй хэрэглэгч join хийж
// чадахгүй.

export async function joinWordSearch(puzzleId: string): Promise<ActionResult<{ joined: boolean }>> {
  try {
    if (!isValidUuid(puzzleId)) return { ok: false, error: "Үг олдог олдсонгүй." };
    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [puzzle] = await db
      .select({
        id: wordsearchPuzzles.id, status: wordsearchPuzzles.status, audienceType: wordsearchPuzzles.audienceType,
        registrationOpensAt: wordsearchPuzzles.registrationOpensAt, registrationClosesAt: wordsearchPuzzles.registrationClosesAt,
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };
    if (puzzle.status === "closed") return { ok: false, error: "Энэ үг олдог хаагдсан байна." };
    if (puzzle.status !== "published") return { ok: false, error: "Үг олдог нийтлэгдээгүй байна." };

    const phase = computeWordSearchPhase(puzzle.status, puzzle.registrationOpensAt, puzzle.registrationClosesAt);
    if (phase === "registration_not_started") return { ok: false, error: "Бүртгэл хараахан эхлээгүй байна." };
    if (phase === "playing") return { ok: false, error: "Бүртгэлийн хугацаа дууссан байна." };

    const isMember = await isWordSearchAudienceMember(orgId, puzzleId, userId, normalizeWordSearchAudienceType(puzzle.audienceType));
    if (!isMember) return { ok: false, error: "Танд оногдоогүй." };

    const inserted = await db.insert(wordsearchParticipants)
      .values({ puzzleId, organizationId: orgId, userId })
      .onConflictDoNothing({ target: [wordsearchParticipants.puzzleId, wordsearchParticipants.userId] })
      .returning({ id: wordsearchParticipants.id });

    // Зөвхөн ШИНЭЭР нэгдсэн үед broadcast хийнэ (аль хэдийн нэгдсэн хэрэглэгч дахин
    // "Нэгдэх" дарвал onConflictDoNothing чимээгүй skip хийнэ — давхар эвент илгээхгүй).
    if (inserted.length > 0) {
      wordsearchEmitter.emitToPuzzle(puzzleId, {
        type: "participant_joined",
        userId,
        name: session.user.name ?? "",
      });
    }

    revalidatePath("/quiz");
    return { ok: true, data: { joined: true } };
  } catch (err) {
    console.error("joinWordSearch error:", err);
    return { ok: false, error: "Нэгдэхэд алдаа гарлаа." };
  }
}

// ── startWordSearchAttempt ───────────────────────────────────────
// ЗӨВХӨН mutation (attempt мөр claim/үүсгэх) — crossword-ийн startCrosswordAttempt-тай ЯГ
// ижил бүтэц (advisory lock, tx доторх FOR UPDATE дахин уншилт, timestamptz→Date гар
// хөрвүүлэлт). Тоглох хуудас (RSC) ЭНЭ функцийг ХЭЗЭЭ Ч дуудахгүй — зөвхөн "Тоглох" товчийн
// click event-ээс дуудна.

export async function startWordSearchAttempt(puzzleId: string): Promise<ActionResult<
  { attemptId: string; alreadyPlayed: boolean }
>> {
  try {
    if (!isValidUuid(puzzleId)) return { ok: false, error: "Үг олдог олдсонгүй." };
    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;
    const now     = new Date();

    const [puzzle] = await db
      .select({
        id: wordsearchPuzzles.id, status: wordsearchPuzzles.status,
        registrationOpensAt: wordsearchPuzzles.registrationOpensAt, registrationClosesAt: wordsearchPuzzles.registrationClosesAt,
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };

    // Аль хэдийн эхэлсэн/дуусгасан attempt-тэй хэрэглэгчид status/фаз/join шалгалтыг
    // БҮХЭЛД нь алгасна — crossword-ийн ижил "орох цэгээ хэзээ ч алдахгүй" зарчим.
    const [existingPreCheck] = await db
      .select({ id: wordsearchAttempts.id })
      .from(wordsearchAttempts)
      .where(and(
        eq(wordsearchAttempts.puzzleId, puzzleId),
        eq(wordsearchAttempts.userId, userId),
        eq(wordsearchAttempts.organizationId, orgId),
      ))
      .limit(1);

    if (!existingPreCheck) {
      if (puzzle.status === "closed") return { ok: false, error: "Энэ үг олдог хаагдсан байна." };
      if (puzzle.status !== "published") return { ok: false, error: "Үг олдог нийтлэгдээгүй байна." };
      const phase = computeWordSearchPhase(puzzle.status, puzzle.registrationOpensAt, puzzle.registrationClosesAt, now);
      if (phase !== "playing") {
        return { ok: false, error: "Тоглолт хараахан эхлээгүй байна. Эхлээд бүртгүүлнэ үү." };
      }

      // Join (wordsearch_participants) write-once тул tx-ээс ГАДНАХ шалгалт хангалттай —
      // crossword-ийн ижил зарчим (нэмэлт pool холболт/цоож шаардлагагүй).
      const [participant] = await db
        .select({ id: wordsearchParticipants.id })
        .from(wordsearchParticipants)
        .where(and(
          eq(wordsearchParticipants.puzzleId, puzzleId),
          eq(wordsearchParticipants.userId, userId),
          eq(wordsearchParticipants.organizationId, orgId),
        ))
        .limit(1);
      if (!participant) return { ok: false, error: "Та энэ үг олдогт нэгдээгүй байна." };
    }

    type TxResult =
      | { kind: "already"; attemptId: string }
      | { kind: "resume"; attemptId: string }
      | { kind: "new"; attemptId: string };

    const txResult: TxResult = await db.transaction(async (tx) => {
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${puzzleId + ":" + userId})::bigint)`,
      );

      const [existing] = await tx
        .select({ id: wordsearchAttempts.id, status: wordsearchAttempts.status })
        .from(wordsearchAttempts)
        .where(and(
          eq(wordsearchAttempts.puzzleId, puzzleId),
          eq(wordsearchAttempts.userId, userId),
          eq(wordsearchAttempts.organizationId, orgId),
        ))
        .limit(1);

      if (existing) {
        if (existing.status === "submitted") {
          return { kind: "already" as const, attemptId: existing.id };
        }
        return { kind: "resume" as const, attemptId: existing.id };
      }

      // Шинэ attempt үүсгэхээс өмнө wordsearch_puzzles мөрийг FOR UPDATE-ээр ЭРХ
      // МЭДЭЛТЭЙГЭЭР дахин уншина — closeWordSearch-ийн transaction яг энэ мөрийг
      // UPDATE-ээр түгждэг тул mutual exclusion цоорхойгүй болно.
      const freshRows = await tx.execute(sql`
        SELECT status, registration_opens_at AS "registrationOpensAt", registration_closes_at AS "registrationClosesAt"
        FROM wordsearch_puzzles
        WHERE id = ${puzzleId} AND organization_id = ${orgId}
        FOR UPDATE
      `);
      // ЧУХАЛ: raw tx.execute() нь Drizzle-ийн typed select-ээс ЯЛГААТАЙГААР timestamptz-ийг
      // Date ОБЪЕКТ БИШ, STRING хэлбэрээр буцаадаг (crossword-ийн startCrosswordAttempt-д
      // олдсон яг ижил алдаа) — Date/string харьцуулбал ҮРГЭЛЖ FALSE гарч фаз хэзээ ч
      // "playing" болж чадахгүй "чимээгүй" алдаа үүсгэдэг тул ЗААВАЛ Date-рүү хөрвүүлнэ.
      const rawFreshPuzzle = (freshRows as unknown as {
        status: string; registrationOpensAt: string | null; registrationClosesAt: string | null;
      }[])[0];
      const freshPuzzle = rawFreshPuzzle && {
        status: rawFreshPuzzle.status,
        registrationOpensAt: rawFreshPuzzle.registrationOpensAt ? new Date(rawFreshPuzzle.registrationOpensAt) : null,
        registrationClosesAt: rawFreshPuzzle.registrationClosesAt ? new Date(rawFreshPuzzle.registrationClosesAt) : null,
      };

      // FOR UPDATE-ийн цоожийг хүлээх хугацаанд (closeWordSearch-ийн sweep удаж болзошгүй)
      // "now" хуучирч болохгүй тул цоож авсны дараа шинээр авна.
      const txNow = new Date();

      if (!freshPuzzle) throw new WordSearchGuardError("Үг олдог олдсонгүй.");
      if (freshPuzzle.status === "closed") throw new WordSearchGuardError("Энэ үг олдог хаагдсан байна.");
      if (freshPuzzle.status !== "published") throw new WordSearchGuardError("Үг олдог нийтлэгдээгүй байна.");
      if (computeWordSearchPhase(freshPuzzle.status, freshPuzzle.registrationOpensAt, freshPuzzle.registrationClosesAt, txNow) !== "playing") {
        throw new WordSearchGuardError("Тоглолт хараахан эхлээгүй байна. Эхлээд бүртгүүлнэ үү.");
      }

      const [{ n: totalWordsCount }] = await tx
        .select({ n: sql<number>`count(*)::int` })
        .from(wordsearchPlacements)
        .where(and(
          eq(wordsearchPlacements.puzzleId, puzzleId),
          eq(wordsearchPlacements.organizationId, orgId),
          eq(wordsearchPlacements.placed, true),
        ));

      const [newAttempt] = await tx
        .insert(wordsearchAttempts)
        .values({ puzzleId, organizationId: orgId, userId, startedAt: txNow, status: "in_progress", totalWordsCount })
        .returning({ id: wordsearchAttempts.id });

      return { kind: "new" as const, attemptId: newAttempt.id };
    });

    revalidatePath("/quiz");
    return { ok: true, data: { attemptId: txResult.attemptId, alreadyPlayed: txResult.kind === "already" } };
  } catch (err) {
    if (err instanceof WordSearchGuardError) return { ok: false, error: err.message };
    console.error("startWordSearchAttempt error:", err);
    return { ok: false, error: "Тоглоом эхлүүлэхэд алдаа гарлаа." };
  }
}

// ── getWordSearchPlayGrid ──────────────────────────────────────────
// ЗӨВХӨН унших — тоглох хуудас (RSC) энэ функцийг дуудна. Бүтэн gridLetters матриц
// (үсэг бүр ил тул нуух шаардлагагүй) БУЦААНА, ГЭХДЭЭ placement-ийн координатыг (startRow/
// startCol/dr/dc) ХЭЗЭЭ Ч ИЛГЭЭХГҮЙ — эс бол network inspector-оор шууд бодуулж cheat хийх
// боломжтой болно (crossword-ийн "үсэг илгээхгүй" зарчмын эсрэг тал: энд координат нуугдана).

export async function getWordSearchPlayGrid(attemptId: string): Promise<ActionResult<PlayGrid>> {
  try {
    if (!isValidUuid(attemptId)) return { ok: false, error: "Оролдлого олдсонгүй." };
    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({ id: wordsearchAttempts.id, puzzleId: wordsearchAttempts.puzzleId, userId: wordsearchAttempts.userId, status: wordsearchAttempts.status })
      .from(wordsearchAttempts)
      .where(and(eq(wordsearchAttempts.id, attemptId), eq(wordsearchAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "in_progress") return { ok: false, error: "Оролдлого дууссан байна." };

    const [puzzle] = await db
      .select({ title: wordsearchPuzzles.title, gridRows: wordsearchPuzzles.gridRows, gridCols: wordsearchPuzzles.gridCols, gridLetters: wordsearchPuzzles.gridLetters, mode: wordsearchPuzzles.mode, status: wordsearchPuzzles.status })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, attempt.puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };

    const placementRows = await db
      .select({ id: wordsearchPlacements.id, word: wordsearchPlacements.word, startRow: wordsearchPlacements.startRow, startCol: wordsearchPlacements.startCol, dr: wordsearchPlacements.dr, dc: wordsearchPlacements.dc })
      .from(wordsearchPlacements)
      .where(and(
        eq(wordsearchPlacements.puzzleId, attempt.puzzleId),
        eq(wordsearchPlacements.organizationId, orgId),
        eq(wordsearchPlacements.placed, true),
      ));

    // Аль хэдийн олдсон үгс — reload хийхэд явцаа сэргээхэд ашиглана (тухайн үг аль хэдийн
    // шийдэгдсэн тул координатыг нь ил гаргах нь cheat-ийн ач холбогдолгүй).
    const foundRows = await db
      .select({ placementId: wordsearchFoundWords.placementId })
      .from(wordsearchFoundWords)
      .where(and(eq(wordsearchFoundWords.attemptId, attempt.id), eq(wordsearchFoundWords.organizationId, orgId)));
    const foundSet = new Set(foundRows.map((f) => f.placementId));
    const placementById = new Map(placementRows.map((p) => [p.id, p]));
    const mode = normalizeWordSearchMode(puzzle.mode);
    const allClaims = mode === "race" ? await getWordSearchRaceClaims(orgId, attempt.puzzleId) : [];
    if (mode === "race" && placementRows.length > 0 && allClaims.length >= placementRows.length) {
      // Nothing left to find — finish the race (idempotent; normally findWord already did).
      // No revalidatePath here: this runs during a page render.
      await closeIfAllClaimed(orgId, attempt.puzzleId, puzzle.title, placementRows.length,
        { id: userId, name: session.user.name ?? null }, { revalidate: false });
      return { ok: false, error: "Оролдлого дууссан байна." };
    }
    const claims = allClaims.filter((c) => c.userId !== userId);

    return {
      ok: true,
      data: {
        attemptId: attempt.id,
        puzzleId: attempt.puzzleId,
        title: puzzle.title,
        gridRows: puzzle.gridRows,
        gridCols: puzzle.gridCols,
        gridLetters: puzzle.gridLetters,
        words: placementRows.map((p) => ({ placementId: p.id, word: p.word })),
        foundWords: [...foundSet]
          .map((placementId) => placementById.get(placementId))
          // placed=true шүүлтэд байхгүй (онолын хувьд боломжгүй ч хамгаалалт) placement-ийг
          // алгасна — non-null assertion-оор ерөнхий алдаанд унахаас сэргийлнэ.
          .filter((p): p is NonNullable<typeof p> => p !== undefined)
          .map((p) => ({ placementId: p.id, word: p.word, startRow: p.startRow!, startCol: p.startCol!, dr: p.dr!, dc: p.dc! })),
        mode,
        claims,
      },
    };
  } catch (err) {
    console.error("getWordSearchPlayGrid error:", err);
    return { ok: false, error: "Үг олдог татахад алдаа гарлаа." };
  }
}

// ── findWord ───────────────────────────────────────────────────────
// Тоглогчийн зурсан эхлэх/төгсгөх нүд аль нэг placement-тэй тохирч байгаа эсэхийг серверт
// (placement координатыг клиентэд ХЭЗЭЭ Ч илгээгээгүй тул) шалгана. Олдвол ганц tx дотор
// found_words INSERT (onConflictDoNothing) + зөвхөн ШИНЭЭР ОЛДСОН үед found_words_count+1 —
// аль хэдийн олдсон үгийг дахин зурахад давхар нэмэгдэхгүй (идэмпотент).

// RM-12 (WS-006): the word list stays visible by design, so guard against brute-forcing the grid
// with rapid random selections — per user, generous for real play (a miss also counts).
const findWordAllowed = createRateLimiter(30, 10_000);

export async function findWord(
  attemptId: string,
  startRow: number,
  startCol: number,
  endRow: number,
  endCol: number,
  // Тухайн БРАУЗЕРИЙН таб/холболтын мандатыг тодорхойлох санамсаргүй мөр (WordSearchPlayGrid
  // mount дээр 1 удаа үүсгэнэ) — "word_found" broadcast-аа ӨӨРӨӨ буцаад авахад (SSE бол
  // тухайн puzzle-ийн БҮХ холболт руу явдаг) "+1" toast-ыг ӨӨРТӨӨ харуулахгүй байхад
  // ашиглана. userId-аар шүүх нь НЭГ хэрэглэгч 2 таб/browser нээвэл (жишээ: гараар турших
  // үед) хоёулаа chill өөрийнхөө toast-ыг дарж, БУСАД табд ч гарахгүй болгодог байсан —
  // clientId нь account БИШ, ХОЛБОЛТ тус бүрд өвөрмөц тул энэ асуудлыг зассан.
  clientId?: string,
): Promise<ActionResult<{ found: boolean; placementId?: string; word?: string; takenBy?: WordSearchRaceClaim }>> {
  try {
    const parsed = findWordInputSchema.safeParse({ attemptId, startRow, startCol, endRow, endCol });
    if (!parsed.success) return { ok: false, error: "Сонголт буруу." };
    const safeClientId = typeof clientId === "string" ? clientId.slice(0, 64) : undefined;

    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;
    if (!findWordAllowed(userId)) return { ok: false, error: "Хэт олон оролдлого. Түр хүлээгээд дахин оролдоно уу." };

    const [attempt] = await db
      .select({ id: wordsearchAttempts.id, puzzleId: wordsearchAttempts.puzzleId, userId: wordsearchAttempts.userId, status: wordsearchAttempts.status })
      .from(wordsearchAttempts)
      .where(and(eq(wordsearchAttempts.id, parsed.data.attemptId), eq(wordsearchAttempts.organizationId, orgId)))
      .limit(1);
    if (!attempt) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "in_progress") return { ok: true, data: { found: false } };

    // gridLetters-ийг ЭНД (клиентэд аль хэдийн бүтэн илгээгддэг тул шинэ мэдээлэл алдагдахгүй)
    // уншиж, зурсан ЗАМЫН дагуух ЖИНХЭНЭ ҮСГҮҮДЭЭР шалгана — placement-ийн ЯГ координатаар
    // ХЯЗГААРЛАХГҮЙ (2026-09-04 засвар, доорх computeSelectionMatch-ийн comment-ийг үз):
    // богино үг grid-д санамсаргүй ДАВХАРДАЖ гарвал ч, эсрэг чиглэлд зурсан ч зөв тооцно.
    // Хоёр query бие даасан (нэг нь puzzle, нөгөө нь placements) тул Promise.all-аар зэрэг.
    const [[puzzleGrid], placementRows] = await Promise.all([
      db
        .select({ gridLetters: wordsearchPuzzles.gridLetters, mode: wordsearchPuzzles.mode, title: wordsearchPuzzles.title })
        .from(wordsearchPuzzles)
        .where(and(eq(wordsearchPuzzles.id, attempt.puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
        .limit(1),
      db
        .select({
          id: wordsearchPlacements.id, word: wordsearchPlacements.word,
          startRow: wordsearchPlacements.startRow, startCol: wordsearchPlacements.startCol,
          dr: wordsearchPlacements.dr, dc: wordsearchPlacements.dc,
        })
        .from(wordsearchPlacements)
        .where(and(
          eq(wordsearchPlacements.puzzleId, attempt.puzzleId),
          eq(wordsearchPlacements.organizationId, orgId),
          eq(wordsearchPlacements.placed, true),
        )),
    ]);
    if (!puzzleGrid) return { ok: false, error: "Үг олдог олдсонгүй." };
    const race = normalizeWordSearchMode(puzzleGrid.mode) === "race";

    const matchedId = computeSelectionMatch(
      parsed.data.startRow, parsed.data.startCol, parsed.data.endRow, parsed.data.endCol,
      puzzleGrid.gridLetters, placementRows,
    );
    if (!matchedId) return { ok: true, data: { found: false } };
    const matched = placementRows.find((p) => p.id === matchedId)!;

    // Attempt мөрийг FOR UPDATE-ээр цоожилж ДАХИН ШАЛГАСНЫ дараа л бичнэ — closeWordSearch/
    // submitWordSearchAttempt яг энэ мөчид "in_progress"→"submitted" claim хийсэн бол
    // found_words INSERT хийгдэхээс өмнө блоклогдож, commit хийгдсэний дараа "submitted"
    // харагдаад чимээгүй skip хийнэ (эс бол оноонд ороогүй "found" мөр үлдэх race байсан).
    const txResult = await db.transaction(async (tx) => {
      const lockedRows = await tx.execute(sql`
        SELECT status FROM wordsearch_attempts WHERE id = ${attempt.id} AND organization_id = ${orgId} FOR UPDATE
      `);
      const lockedStatus = (lockedRows as unknown as { status: string }[])[0]?.status;
      if (lockedStatus !== "in_progress") return { committed: false, newlyFound: false };

      // RM-08: in race mode the row also claims the word. The partial unique index
      // (placement_id WHERE race_claim) lets only the first INSERT through — a concurrent
      // one waits on the index and then becomes a no-op, so the DB decides who was first.
      // No conflict target: both that index and (attempt, placement) must be absorbed.
      const inserted = race
        ? await tx.insert(wordsearchFoundWords)
            .values({ attemptId: attempt.id, organizationId: orgId, placementId: matchedId, raceClaim: true })
            .onConflictDoNothing()
            .returning({ id: wordsearchFoundWords.id })
        : await tx.insert(wordsearchFoundWords)
            .values({ attemptId: attempt.id, organizationId: orgId, placementId: matchedId })
            .onConflictDoNothing({ target: [wordsearchFoundWords.attemptId, wordsearchFoundWords.placementId] })
            .returning({ id: wordsearchFoundWords.id });

      if (inserted.length > 0) {
        await tx.update(wordsearchAttempts)
          .set({ foundWordsCount: sql`${wordsearchAttempts.foundWordsCount} + 1` })
          .where(eq(wordsearchAttempts.id, attempt.id));
      }
      return { committed: true, newlyFound: inserted.length > 0 };
    });

    // Тоглолт яг энэ мөчид (findWord-ийн эхний шалгалт ба FOR UPDATE lock хооронд) хаагдсан
    // бол бичигдээгүй тул "олдсонгүй" гэж буцаана — клиент дээр "олдсон" гэж ногоон болоод,
    // үр дүнгийн хуудсанд "олдоогүй" гэж харагдах зөрүүнээс сэргийлнэ.
    if (!txResult.committed) return { ok: true, data: { found: false } };

    if (race && !txResult.newlyFound) {
      // Either this player already holds the word (re-drawn) or someone else took it first.
      const [owner] = await getWordSearchRaceClaims(orgId, attempt.puzzleId, matchedId);
      if (owner && owner.userId !== userId) return { ok: true, data: { found: false, takenBy: owner } };
    }

    // Зөвхөн ШИНЭЭР олдсон үед л broadcast хийнэ (аль хэдийн олдсон үгийг дахин зурахад
    // leaderboard өөрчлөгдөхгүй тул дэмий эвент явуулахгүй). "word_found" нь бусад
    // тоглогчийн дэлгэц дээрх богино хөвөгч "нэр +1" мэдэгдэлд зориулагдсан хөнгөн эвент —
    // клиент `originClientId`-аараа шүүж ӨӨРИЙН олсон үгэнд давхар мэдэгдэл харахгүй
    // (userId-аар ШҮҮХГҮЙ — нэг account 2 таб/browser-т нээвэл хоёуланд нь дарагдана байсан).
    if (txResult.newlyFound && race) {
      // Everyone's grid marks the word as taken (coordinates are public once a word is claimed).
      const claim: WordSearchRaceClaim = {
        placementId: matchedId, word: matched.word,
        startRow: matched.startRow ?? 0, startCol: matched.startCol ?? 0, dr: matched.dr ?? 0, dc: matched.dc ?? 0,
        userId, name: await shortNameOf(orgId, userId, session.user.name),
      };
      wordsearchEmitter.emitToPuzzle(attempt.puzzleId, { type: "word_claimed", claim, originClientId: safeClientId ?? null });
      // Awaited (not fire-and-forget) so revalidatePath still runs inside this request.
      try {
        await closeIfAllClaimed(orgId, attempt.puzzleId, puzzleGrid.title, placementRows.length, { id: userId, name: session.user.name ?? null });
      } catch (err) {
        console.error("wordsearch race auto-close алдаа:", err);
      }
    }

    if (txResult.newlyFound) {
      wordsearchEmitter.emitToPuzzle(attempt.puzzleId, {
        type: "word_found",
        userId,
        name: session.user.name ?? "",
        originClientId: safeClientId ?? null,
      });
      // puzzle тус бүрд trailing debounce-той — олон тоглогч зэрэг үг олоход (burst) leaderboard
      // query/broadcast-ыг нэгтгэнэ (scheduleBroadcast дотроо алдаа барьдаг тул unhandled
      // rejection-оор процесс унахгүй). "хэдэн оролцогчоос хэд нь тааcан" badge-д зориулсан
      // word_progress snapshot-ыг ЯГ ИЖИЛ debounce цонхонд хамт явуулна (нэмэлт timer хэрэггүй).
      wordsearchEmitter.scheduleBroadcast(attempt.puzzleId, orgId, async () => {
        const [rows, progress] = await Promise.all([
          getWordSearchLiveLeaderboardRows(orgId, attempt.puzzleId),
          getWordSearchWordProgress(orgId, attempt.puzzleId),
        ]);
        wordsearchEmitter.emitToPuzzle(attempt.puzzleId, { type: "leaderboard", rows });
        wordsearchEmitter.emitToPuzzle(attempt.puzzleId, { type: "word_progress", ...progress });
      });
    }

    return { ok: true, data: { found: true, placementId: matchedId, word: matched.word } };
  } catch (err) {
    console.error("findWord error:", err);
    return { ok: false, error: "Үг шалгахад алдаа гарлаа." };
  }
}

// ── submitWordSearchAttempt ────────────────────────────────────────
// Хэрэглэгч гараар "Дуусгах" дарахад дуудагдана (бүх үг олоогүй ч дуусгаж болно). Прогресс
// (found_words_count) аль хэдийн найдвартай хадгалагдсан тул зөвхөн хугацаа/оноог эцэслэнэ.

export async function submitWordSearchAttempt(attemptId: string): Promise<ActionResult<{ score: number }>> {
  try {
    if (!isValidUuid(attemptId)) return { ok: false, error: "Оролдлого олдсонгүй." };

    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attemptPreCheck] = await db
      .select({ id: wordsearchAttempts.id, puzzleId: wordsearchAttempts.puzzleId, status: wordsearchAttempts.status, userId: wordsearchAttempts.userId, score: wordsearchAttempts.score })
      .from(wordsearchAttempts)
      .where(and(eq(wordsearchAttempts.id, attemptId), eq(wordsearchAttempts.organizationId, orgId)))
      .limit(1);
    if (!attemptPreCheck) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attemptPreCheck.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };

    if (attemptPreCheck.status !== "in_progress") {
      // Идэмпотент — дахин бодохгүй, өмнөх хадгалсан үр дүнг буцаана (жишээ: admin аль
      // хэдийн "Хаах" дараад автоматаар дуусгасан байж болно).
      return { ok: true, data: { score: attemptPreCheck.score } };
    }

    // found_words_count-ыг ЗААВАЛ claim-тай НЭГ tx дотор, FOR UPDATE-ээр цоожилсны дараа
    // унших ёстой — эс бол хэрэглэгчийн сүүлийн findWord (found_words_count+1) commit
    // хийгдэхээс өмнө "Дуусгах" дарвал тэр үг оноонд ороогүй үлдэнэ (stale read race).
    const [puzzleMode] = await db
      .select({ mode: wordsearchPuzzles.mode })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, attemptPreCheck.puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    const mode = normalizeWordSearchMode(puzzleMode?.mode);

    const result = await db.transaction(async (tx) => {
      const lockedRows = await tx.execute(sql`
        SELECT status, started_at AS "startedAt", found_words_count AS "foundWordsCount",
               total_words_count AS "totalWordsCount", score
        FROM wordsearch_attempts
        WHERE id = ${attemptId} AND organization_id = ${orgId}
        FOR UPDATE
      `);
      const raw = (lockedRows as unknown as {
        status: string; startedAt: string; foundWordsCount: number; totalWordsCount: number; score: number;
      }[])[0];
      if (!raw || raw.status !== "in_progress") {
        return { score: raw?.score ?? 0, changed: false };
      }

      const elapsedSeconds = Math.max(0, (Date.now() - new Date(raw.startedAt).getTime()) / 1000);
      const { score } = computeWordSearchScoreForMode(mode, {
        foundWordsCount: raw.foundWordsCount, totalWordsCount: raw.totalWordsCount, elapsedSeconds,
      });

      await tx.update(wordsearchAttempts)
        .set({ submittedAt: new Date(), status: "submitted", score })
        .where(eq(wordsearchAttempts.id, attemptId));

      return { score, changed: true };
    });

    revalidatePath("/quiz");

    if (mode === "race" && result.changed) {
      // A failed auto-close gets another chance whenever a racer finishes.
      try {
        const [{ n: placed }] = await db
          .select({ n: sql<number>`count(*)::int` })
          .from(wordsearchPlacements)
          .where(and(eq(wordsearchPlacements.puzzleId, attemptPreCheck.puzzleId), eq(wordsearchPlacements.organizationId, orgId), eq(wordsearchPlacements.placed, true)));
        const [p] = await db.select({ title: wordsearchPuzzles.title }).from(wordsearchPuzzles)
          .where(and(eq(wordsearchPuzzles.id, attemptPreCheck.puzzleId), eq(wordsearchPuzzles.organizationId, orgId))).limit(1);
        await closeIfAllClaimed(orgId, attemptPreCheck.puzzleId, p?.title ?? "", placed, { id: userId, name: session.user.name ?? null });
      } catch (err) {
        console.error("wordsearch race auto-close (submit) алдаа:", err);
      }
    }

    // Эцсийн оноо тогтоомогц бусад тоглогч/admin-ийн leaderboard панель шинэчлэгдэх ёстой —
    // findWord-оос ялгаатай, ЭНЭ нь ховор (тоглогч бүрд 1 удаа) эвент тул debounce ХЭРЭГГҮЙ,
    // шууд broadcast хийнэ.
    if (result.changed) {
      void (async () => {
        const rows = await getWordSearchLiveLeaderboardRows(orgId, attemptPreCheck.puzzleId);
        wordsearchEmitter.emitToPuzzle(attemptPreCheck.puzzleId, { type: "leaderboard", rows });
      })().catch((err) => console.error("wordsearch submit leaderboard broadcast алдаа:", err));
    }

    return { ok: true, data: { score: result.score } };
  } catch (err) {
    console.error("submitWordSearchAttempt error:", err);
    return { ok: false, error: "Хариулт илгээхэд алдаа гарлаа." };
  }
}

// ── getWordSearchAttemptResult ─────────────────────────────────────

export async function getWordSearchAttemptResult(attemptId: string): Promise<ActionResult<WordSearchAttemptResult>> {
  try {
    if (!isValidUuid(attemptId)) return { ok: false, error: "Оролдлого олдсонгүй." };
    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({
        id: wordsearchAttempts.id, puzzleId: wordsearchAttempts.puzzleId, userId: wordsearchAttempts.userId,
        startedAt: wordsearchAttempts.startedAt, submittedAt: wordsearchAttempts.submittedAt,
        status: wordsearchAttempts.status, score: wordsearchAttempts.score,
        foundWordsCount: wordsearchAttempts.foundWordsCount, totalWordsCount: wordsearchAttempts.totalWordsCount,
      })
      .from(wordsearchAttempts)
      .where(and(eq(wordsearchAttempts.id, attemptId), eq(wordsearchAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "submitted") return { ok: false, error: "Тоглоом дуусаагүй байна." };

    const [puzzle] = await db
      .select({ title: wordsearchPuzzles.title, gridRows: wordsearchPuzzles.gridRows, gridCols: wordsearchPuzzles.gridCols, gridLetters: wordsearchPuzzles.gridLetters, mode: wordsearchPuzzles.mode, status: wordsearchPuzzles.status })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, attempt.puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    const resultMode = normalizeWordSearchMode(puzzle?.mode);
    const takenByPlacement = resultMode === "race"
      ? new Map((await getWordSearchRaceClaims(orgId, attempt.puzzleId)).filter((c) => c.userId !== userId).map((c) => [c.placementId, c.name]))
      : new Map<string, string>();

    const placements = await db
      .select({ id: wordsearchPlacements.id, word: wordsearchPlacements.word, startRow: wordsearchPlacements.startRow, startCol: wordsearchPlacements.startCol, dr: wordsearchPlacements.dr, dc: wordsearchPlacements.dc })
      .from(wordsearchPlacements)
      .where(and(
        eq(wordsearchPlacements.puzzleId, attempt.puzzleId),
        eq(wordsearchPlacements.organizationId, orgId),
        eq(wordsearchPlacements.placed, true),
      ));

    const foundRows = await db
      .select({ placementId: wordsearchFoundWords.placementId })
      .from(wordsearchFoundWords)
      .where(and(eq(wordsearchFoundWords.attemptId, attemptId), eq(wordsearchFoundWords.organizationId, orgId)));
    const foundSet = new Set(foundRows.map((f) => f.placementId));

    return {
      ok: true,
      data: {
        attemptId: attempt.id,
        puzzleId: attempt.puzzleId,
        title: puzzle?.title ?? "",
        gridRows: puzzle?.gridRows ?? 0,
        gridCols: puzzle?.gridCols ?? 0,
        gridLetters: puzzle?.gridLetters ?? [],
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        score: attempt.score,
        foundWordsCount: attempt.foundWordsCount,
        totalWordsCount: attempt.totalWordsCount,
        mode: resultMode,
        words: placements.map((p) => {
          const found = foundSet.has(p.id);
          const takenBy = takenByPlacement.get(p.id) ?? null;
          // Race still running: a word nobody has taken yet must not be revealed (a finished
          // player could pass its position on to someone still playing).
          const revealed = !(resultMode === "race" && puzzle?.status !== "closed" && !found && !takenBy);
          return {
            placementId: p.id, word: p.word,
            startRow: revealed ? p.startRow! : 0, startCol: revealed ? p.startCol! : 0,
            dr: revealed ? p.dr! : 0, dc: revealed ? p.dc! : 0,
            found, takenBy, revealed,
          };
        }),
      },
    };
  } catch (err) {
    console.error("getWordSearchAttemptResult error:", err);
    return { ok: false, error: "Үр дүн татахад алдаа гарлаа." };
  }
}

// ── getWordSearchAttemptLeaderboard ────────────────────────────────
// Тоглогчийн ӨӨРИЙН үр дүнгийн хуудсанд зориулсан leaderboard — ЗӨВХӨН ӨӨРИЙН attempt
// "submitted" болсны дараа л дуудагдана (доорх шалгалт), ГЭХДЭЭ АГУУЛГА нь "live" (2026-09-04
// засвар): бусад тоглогч ХАРААХАН тоглож дуусаагүй байж болох тул тэдний ОДООГИЙН явцыг ч
// оруулна (getWordSearchLiveLeaderboardRows) — статик "зөвхөн дуусгасан" биш.

export async function getWordSearchAttemptLeaderboard(attemptId: string): Promise<ActionResult<WordSearchAttemptLeaderboardEntry[]>> {
  try {
    if (!isValidUuid(attemptId)) return { ok: false, error: "Оролдлого олдсонгүй." };

    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({ puzzleId: wordsearchAttempts.puzzleId, userId: wordsearchAttempts.userId, status: wordsearchAttempts.status })
      .from(wordsearchAttempts)
      .where(and(eq(wordsearchAttempts.id, attemptId), eq(wordsearchAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "submitted") return { ok: false, error: "Тоглоом дуусаагүй байна." };

    // ӨӨРИЙН attempt дуусаагүй бол ЭНЭ функц огт дуудагдахгүй (дээрх шалгалт) — ГЭХДЭЭ
    // жагсаалтын АГУУЛГА нь одоо "live" эх сурвалж ашиглана (in_progress + submitted
    // хоёуланг), учир нь бусад тоглогч ЯВЦДАА байж болно — тэдний "одоогийн" явц/оноог
    // энэ (статик, эхний ачаалалт) жагсаалт ХАРУУЛНА, дараа нь клиент SSE-ээр (ижил
    // /api/wordsearch/[id]/stream, "leaderboard" эвент) live шинэчлэгдэнэ.
    const rows = await getWordSearchLiveLeaderboardRows(orgId, attempt.puzzleId);

    return {
      ok: true,
      data: rows.map((r, i) => ({
        userId: r.userId,
        name: r.name,
        avatarUrl: r.avatarUrl,
        score: r.score,
        foundWordsCount: r.foundWordsCount,
        totalWordsCount: r.totalWordsCount,
        elapsedSeconds: r.elapsedSeconds,
        rank: i + 1,
        isMe: r.userId === userId,
      })),
    };
  } catch (err) {
    console.error("getWordSearchAttemptLeaderboard error:", err);
    return { ok: false, error: "Тэргүүлэгчдийн жагсаалт татахад алдаа гарлаа." };
  }
}

// ── RM-08 helpers ──────────────────────────────────────────────────

async function shortNameOf(orgId: string, userId: string, fallback: string | null | undefined): Promise<string> {
  const [u] = await db
    .select({ lastName: users.lastName, firstName: users.firstName })
    .from(users)
    .where(and(eq(users.id, userId), eq(users.organizationId, orgId)))
    .limit(1);
  return u ? formatShortName(u.lastName, u.firstName) : (fallback ?? "Тоглогч");
}

/** Race mode: once every placed word has an owner nothing is left to find — finish for everyone. */
async function closeIfAllClaimed(
  orgId: string, puzzleId: string, title: string, placedCount: number, actor: { id: string; name: string | null },
  opts: { revalidate?: boolean } = {},
): Promise<boolean> {
  if (placedCount === 0) return false;
  const [{ n }] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(wordsearchFoundWords)
    .innerJoin(wordsearchPlacements, eq(wordsearchPlacements.id, wordsearchFoundWords.placementId))
    .where(and(
      eq(wordsearchPlacements.puzzleId, puzzleId),
      eq(wordsearchPlacements.organizationId, orgId),
      eq(wordsearchFoundWords.organizationId, orgId),
      eq(wordsearchFoundWords.raceClaim, true),
    ));
  if (n < placedCount) return false;
  const res = await closeWordSearchPuzzle({ orgId, puzzleId, title, mode: "race", actor, reason: "all_claimed" });
  if (res.closed && opts.revalidate !== false) {
    revalidatePath("/quiz");
    revalidatePath("/wordsearch/manage");
    revalidatePath(`/wordsearch/manage/${puzzleId}`);
  }
  return res.closed;
}
