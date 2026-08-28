"use server";

import { revalidatePath } from "next/cache";
import { eq, and, or, inArray, asc, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  crosswords, crosswordPlacements, crosswordQuestions, crosswordAttempts, crosswordAnswers,
  crosswordTargets, normalizeCrosswordAudienceType,
} from "@/db/schema/crossword";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { normalizeAnswer } from "@/lib/crossword/normalize";
import { computeCrosswordScore } from "@/lib/crossword/scoring";
import { isCrosswordAudienceMember } from "@/lib/crossword/audience";
import { type ActionResult } from "./types";

const MAX_SUBMITTED_WORD_LENGTH = 255; // crosswordAnswers.submittedWord column cap

// ── Public types ───────────────────────────────────────────────

export type MyCrosswordItem = {
  id: string;
  title: string;
  gridRows: number;
  gridCols: number;
  wordCount: number;
  status: "draft" | "published" | "closed";
  availableFrom: Date | null;
  availableTo: Date | null;
  myStatus: "not_started" | "in_progress" | "submitted";
  myAttemptId: string | null;
  myScore: number | null;
};

export type PlayPlacement = {
  placementId: string;
  question: string;
  row: number;
  col: number;
  direction: string;
  clueNumber: number | null;
  length: number;
  // word letters НЬ ХЭЗЭЭ Ч ИЛГЭЭГДЭХГҮЙ
};

export type PlayGrid = {
  attemptId: string;
  crosswordId: string;
  title: string;
  gridRows: number;
  gridCols: number;
  placements: PlayPlacement[];
};

export type CrosswordAttemptResult = {
  attemptId: string;
  crosswordId: string;
  title: string;
  startedAt: Date;
  submittedAt: Date | null;
  score: number;
  baseScore: number;
  timeBonus: number;
  correctLettersCount: number;
  totalLettersCount: number;
  words: {
    placementId: string;
    question: string;
    clueNumber: number | null;
    direction: string;
    row: number;
    col: number;
    word: string;
    submittedWord: string | null;
    isCorrect: boolean;
  }[];
};

// ── getMyCrosswords ──────────────────────────────────────────────

export async function getMyCrosswords(): Promise<ActionResult<MyCrosswordItem[]>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    // Хэрэглэгчийн БҮХ attempt-ийг эхэлж татна (жагсаалтад attempt-тэй crossword-ийг
    // status-аас (жишээ нь unpublish→draft) үл хамааран харуулж, дуусгах/үр дүн харах
    // орох цэгийг хэзээ ч алдахгүй байхын тулд).
    const myAttempts = await db
      .select({
        crosswordId: crosswordAttempts.crosswordId,
        id:          crosswordAttempts.id,
        status:      crosswordAttempts.status,
        score:       crosswordAttempts.score,
      })
      .from(crosswordAttempts)
      .where(and(eq(crosswordAttempts.organizationId, orgId), eq(crosswordAttempts.userId, userId)));
    const attemptMap = new Map(myAttempts.map((a) => [a.crosswordId, a]));
    const myAttemptCrosswordIds = myAttempts.map((a) => a.crosswordId);

    const allRows = await db
      .select({
        id: crosswords.id, title: crosswords.title, gridRows: crosswords.gridRows, gridCols: crosswords.gridCols,
        audienceType: crosswords.audienceType, status: crosswords.status,
        availableFrom: crosswords.availableFrom, availableTo: crosswords.availableTo,
      })
      .from(crosswords)
      .where(and(
        eq(crosswords.organizationId, orgId),
        or(
          inArray(crosswords.status, ["published", "closed"]),
          myAttemptCrosswordIds.length > 0 ? inArray(crosswords.id, myAttemptCrosswordIds) : sql`false`,
        ),
      ));

    if (allRows.length === 0) return { ok: true, data: [] };

    // "all" — dynamic, шалгах шаардлагагүй (org гишүүн бол харагдана). Бусад
    // audienceType-той crossword-ыг crossword_targets snapshot-оор шүүнэ.
    const scopedIds = allRows.filter((r) => r.audienceType !== "all").map((r) => r.id);
    const myTargetedIds = scopedIds.length === 0
      ? new Set<string>()
      : new Set(
          (await db
            .select({ crosswordId: crosswordTargets.crosswordId })
            .from(crosswordTargets)
            .where(and(
              inArray(crosswordTargets.crosswordId, scopedIds),
              eq(crosswordTargets.userId, userId),
              eq(crosswordTargets.organizationId, orgId),
            ))
          ).map((t) => t.crosswordId),
        );

    const rows = allRows.filter((r) => r.audienceType === "all" || myTargetedIds.has(r.id));
    if (rows.length === 0) return { ok: true, data: [] };
    const crosswordIds = rows.map((r) => r.id);

    const counts = await db
      .select({
        crosswordId: crosswordPlacements.crosswordId,
        wordCount: sql<number>`count(*) filter (where ${crosswordPlacements.placed} = true)::int`,
      })
      .from(crosswordPlacements)
      .where(and(
        inArray(crosswordPlacements.crosswordId, crosswordIds),
        eq(crosswordPlacements.organizationId, orgId),
      ))
      .groupBy(crosswordPlacements.crosswordId);
    const countMap = new Map(counts.map((c) => [c.crosswordId, c.wordCount]));

    return {
      ok: true,
      data: rows.map((r) => {
        const attempt = attemptMap.get(r.id);
        return {
          id: r.id,
          title: r.title,
          gridRows: r.gridRows,
          gridCols: r.gridCols,
          wordCount: countMap.get(r.id) ?? 0,
          status: r.status as "draft" | "published" | "closed",
          availableFrom: r.availableFrom,
          availableTo: r.availableTo,
          myStatus: attempt ? (attempt.status as "in_progress" | "submitted") : "not_started",
          myAttemptId: attempt?.id ?? null,
          myScore: attempt?.status === "submitted" ? attempt.score : null,
        };
      }),
    };
  } catch (err) {
    console.error("getMyCrosswords error:", err);
    return { ok: false, error: "Үгийн сүлжээ татахад алдаа гарлаа." };
  }
}

// ── startCrosswordAttempt ────────────────────────────────────────
// ЗӨВХӨН mutation (attempt мөр claim/үүсгэх) — тор өгөгдлийг буцаахгүй. Тоглох хуудас
// (RSC) энэ функцийг ХЭЗЭЭ Ч дуудахгүй (Link prefetch/hover нь санамсаргүй цаг эхлүүлэх
// эрсдэлтэй тул) — зөвхөн хэрэглэгчийн "Тоглох" товчийн click event-ээс дуудна.

export async function startCrosswordAttempt(crosswordId: string): Promise<ActionResult<
  { attemptId: string; alreadyPlayed: boolean }
>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;
    const now     = new Date();

    const [cw] = await db
      .select({
        id: crosswords.id, status: crosswords.status, audienceType: crosswords.audienceType,
        availableFrom: crosswords.availableFrom, availableTo: crosswords.availableTo,
      })
      .from(crosswords)
      .where(and(eq(crosswords.id, crosswordId), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };

    // Аль хэдийн эхэлсэн/дуусгасан attempt-тэй хэрэглэгчид status/window/audience
    // шалгалтыг БҮХЭЛД нь алгасна — зөвхөн ШИНЭ эхлэлтийг хаана, хаагдсан/хугацаа
    // дууссаны дараа ч эхэлсэн оролдлогоо үргэлжлүүлэх/дуусгах боломжтой байх ёстой.
    // Аюулгүй, учир нь crossword_targets snapshot хэзээ ч засагддаггүй (update/delete
    // action байхгүй) — attempt үүссэн үед аудиенс гишүүн байсан бол одоо ч гишүүн.
    // Ирээдүйд targeting-ийг засах action нэмвэл энэ таамаглалыг дахин харах хэрэгтэй.
    const [existingPreCheck] = await db
      .select({ id: crosswordAttempts.id })
      .from(crosswordAttempts)
      .where(and(
        eq(crosswordAttempts.crosswordId, crosswordId),
        eq(crosswordAttempts.userId, userId),
        eq(crosswordAttempts.organizationId, orgId),
      ))
      .limit(1);

    if (!existingPreCheck) {
      if (cw.status === "closed") return { ok: false, error: "Энэ үгийн сүлжээ хаагдсан байна." };
      if (cw.status !== "published") return { ok: false, error: "Үгийн сүлжээ нийтлэгдээгүй байна." };
      if (cw.availableFrom && now < cw.availableFrom) {
        return { ok: false, error: "Энэ үгийн сүлжээ эхлэх хугацаа хараахан болоогүй байна." };
      }
      if (cw.availableTo && now > cw.availableTo) {
        return { ok: false, error: "Энэ үгийн сүлжээний хугацаа дууссан байна." };
      }

      const isMember = await isCrosswordAudienceMember(orgId, crosswordId, userId, normalizeCrosswordAudienceType(cw.audienceType));
      if (!isMember) return { ok: false, error: "Танд оногдоогүй." };
    }

    type TxResult =
      | { kind: "already"; attemptId: string }
      | { kind: "resume"; attemptId: string }
      | { kind: "new"; attemptId: string };

    const txResult: TxResult = await db.transaction(async (tx) => {
      // Нэг (crosswordId, userId) хосын зэрэг дуудалтыг serialize хийнэ — quiz-take.ts-ийн
      // startAttempt-тэй адил хэв маяг.
      await tx.execute(
        sql`SELECT pg_advisory_xact_lock(hashtext(${crosswordId + ":" + userId})::bigint)`,
      );

      const [existing] = await tx
        .select({ id: crosswordAttempts.id, status: crosswordAttempts.status })
        .from(crosswordAttempts)
        .where(and(
          eq(crosswordAttempts.crosswordId, crosswordId),
          eq(crosswordAttempts.userId, userId),
          eq(crosswordAttempts.organizationId, orgId),
        ))
        .limit(1);

      if (existing) {
        if (existing.status === "submitted") {
          return { kind: "already" as const, attemptId: existing.id };
        }
        return { kind: "resume" as const, attemptId: existing.id };
      }

      const [newAttempt] = await tx
        .insert(crosswordAttempts)
        .values({ crosswordId, organizationId: orgId, userId, startedAt: now, status: "in_progress" })
        .returning({ id: crosswordAttempts.id });

      return { kind: "new" as const, attemptId: newAttempt.id };
    });

    revalidatePath("/quiz");
    return { ok: true, data: { attemptId: txResult.attemptId, alreadyPlayed: txResult.kind === "already" } };
  } catch (err) {
    console.error("startCrosswordAttempt error:", err);
    return { ok: false, error: "Тоглоом эхлүүлэхэд алдаа гарлаа." };
  }
}

// ── getCrosswordPlayGrid ──────────────────────────────────────────
// ЗӨВХӨН унших — тоглох хуудас (RSC) энэ функцийг дуудна. Attempt аль хэдийн
// "in_progress" биш бол алдаа буцаана (тоглогч "Миний тест" хуудас руу буцна).

export async function getCrosswordPlayGrid(attemptId: string): Promise<ActionResult<PlayGrid>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({ id: crosswordAttempts.id, crosswordId: crosswordAttempts.crosswordId, userId: crosswordAttempts.userId, status: crosswordAttempts.status })
      .from(crosswordAttempts)
      .where(and(eq(crosswordAttempts.id, attemptId), eq(crosswordAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "in_progress") return { ok: false, error: "Оролдлого дууссан байна." };

    const [cw] = await db
      .select({ title: crosswords.title, gridRows: crosswords.gridRows, gridCols: crosswords.gridCols })
      .from(crosswords)
      .where(and(eq(crosswords.id, attempt.crosswordId), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };

    const placementRows = await db
      .select({
        id: crosswordPlacements.id,
        row: crosswordPlacements.row,
        col: crosswordPlacements.col,
        direction: crosswordPlacements.direction,
        clueNumber: crosswordPlacements.clueNumber,
        wordLength: sql<number>`length(${crosswordPlacements.word})`,
        question: crosswordQuestions.question,
      })
      .from(crosswordPlacements)
      .leftJoin(crosswordQuestions, eq(crosswordPlacements.questionId, crosswordQuestions.id))
      .where(and(
        eq(crosswordPlacements.crosswordId, attempt.crosswordId),
        eq(crosswordPlacements.organizationId, orgId),
        eq(crosswordPlacements.placed, true),
      ))
      .orderBy(asc(crosswordPlacements.clueNumber));

    return {
      ok: true,
      data: {
        attemptId: attempt.id,
        crosswordId: attempt.crosswordId,
        title: cw.title,
        gridRows: cw.gridRows,
        gridCols: cw.gridCols,
        placements: placementRows.map((p) => ({
          placementId: p.id,
          question: p.question ?? "(асуулт устгагдсан)",
          row: p.row!,
          col: p.col!,
          direction: p.direction!,
          clueNumber: p.clueNumber,
          length: p.wordLength,
        })),
      },
    };
  } catch (err) {
    console.error("getCrosswordPlayGrid error:", err);
    return { ok: false, error: "Үгийн сүлжээ татахад алдаа гарлаа." };
  }
}

// ── submitCrosswordAnswers ────────────────────────────────────────

export async function submitCrosswordAnswers(
  attemptId: string,
  answers: { placementId: string; value: string }[],
): Promise<ActionResult<{ score: number; baseScore: number; timeBonus: number }>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({
        id: crosswordAttempts.id,
        status: crosswordAttempts.status,
        startedAt: crosswordAttempts.startedAt,
        userId: crosswordAttempts.userId,
        crosswordId: crosswordAttempts.crosswordId,
        score: crosswordAttempts.score,
        baseScore: crosswordAttempts.baseScore,
        timeBonus: crosswordAttempts.timeBonus,
      })
      .from(crosswordAttempts)
      .where(and(eq(crosswordAttempts.id, attemptId), eq(crosswordAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };

    if (attempt.status !== "in_progress") {
      // Идэмпотент — дахин бодохгүй, өмнөх хадгалсан үр дүнг буцаана
      return { ok: true, data: { score: attempt.score, baseScore: attempt.baseScore, timeBonus: attempt.timeBonus } };
    }

    const placements = await db
      .select({ id: crosswordPlacements.id, word: crosswordPlacements.word })
      .from(crosswordPlacements)
      .where(and(
        eq(crosswordPlacements.crosswordId, attempt.crosswordId),
        eq(crosswordPlacements.organizationId, orgId),
        eq(crosswordPlacements.placed, true),
      ));

    const valueByPlacement = new Map(answers.map((a) => [a.placementId, a.value]));

    let correctLettersCount = 0;
    let totalLettersCount = 0;
    const answerRows: { attemptId: string; organizationId: string; placementId: string; submittedWord: string; isCorrect: boolean }[] = [];

    for (const p of placements) {
      totalLettersCount += p.word.length;
      const raw = valueByPlacement.get(p.id) ?? "";
      const normalized = normalizeAnswer(raw);
      // Урт зөрвөл (дутуу/илүү бөглөсөн) автоматаар буруу — алдаа шидэхгүй
      const isCorrect = normalized.length === p.word.length && normalized === p.word;
      if (isCorrect) correctLettersCount += p.word.length;
      answerRows.push({
        attemptId,
        organizationId: orgId,
        placementId: p.id,
        submittedWord: normalized.slice(0, MAX_SUBMITTED_WORD_LENGTH),
        isCorrect,
      });
    }

    const elapsedSeconds = Math.max(0, (Date.now() - attempt.startedAt.getTime()) / 1000);
    const { score, baseScore, timeBonus } = computeCrosswordScore({
      correctLettersCount,
      totalLettersCount,
      wordCount: placements.length,
      elapsedSeconds,
    });

    // Нөхцөлт UPDATE-ийг ЭХЭНД "claim" болгож гүйцэтгэнэ — давхар submit (давхар товшилт /
    // retry) зэрэг зэрэгцээ дуудалтуудаас зөвхөн НЭГ нь "in_progress"→"submitted" шилжилтийг
    // амжилттай хийж, crossword_answers-д давхар мөр бичихээс сэргийлнэ (WHERE status=
    // "in_progress" нь мөрийг цоожилж, хожуул дуудалт 0 мөр авч гардаг).
    const claimed = await db.transaction(async (tx) => {
      const updated = await tx
        .update(crosswordAttempts)
        .set({ submittedAt: new Date(), status: "submitted", score, baseScore, timeBonus, correctLettersCount, totalLettersCount })
        .where(and(eq(crosswordAttempts.id, attemptId), eq(crosswordAttempts.status, "in_progress")))
        .returning({ id: crosswordAttempts.id });

      if (updated.length === 0) return false;

      if (answerRows.length > 0) {
        await tx.insert(crosswordAnswers).values(answerRows)
          .onConflictDoNothing({ target: [crosswordAnswers.attemptId, crosswordAnswers.placementId] });
      }
      return true;
    });

    if (!claimed) {
      // Өрсөлдсөн дуудалт өмнө нь claim хийсэн — хадгалсан бодит үр дүнг унш
      const [finalAttempt] = await db
        .select({ score: crosswordAttempts.score, baseScore: crosswordAttempts.baseScore, timeBonus: crosswordAttempts.timeBonus })
        .from(crosswordAttempts)
        .where(eq(crosswordAttempts.id, attemptId))
        .limit(1);
      return { ok: true, data: { score: finalAttempt?.score ?? 0, baseScore: finalAttempt?.baseScore ?? 0, timeBonus: finalAttempt?.timeBonus ?? 0 } };
    }

    revalidatePath("/quiz");
    return { ok: true, data: { score, baseScore, timeBonus } };
  } catch (err) {
    console.error("submitCrosswordAnswers error:", err);
    return { ok: false, error: "Хариулт илгээхэд алдаа гарлаа." };
  }
}

// ── getCrosswordAttemptResult ─────────────────────────────────────

export async function getCrosswordAttemptResult(attemptId: string): Promise<ActionResult<CrosswordAttemptResult>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({
        id: crosswordAttempts.id,
        crosswordId: crosswordAttempts.crosswordId,
        userId: crosswordAttempts.userId,
        startedAt: crosswordAttempts.startedAt,
        submittedAt: crosswordAttempts.submittedAt,
        status: crosswordAttempts.status,
        score: crosswordAttempts.score,
        baseScore: crosswordAttempts.baseScore,
        timeBonus: crosswordAttempts.timeBonus,
        correctLettersCount: crosswordAttempts.correctLettersCount,
        totalLettersCount: crosswordAttempts.totalLettersCount,
      })
      .from(crosswordAttempts)
      .where(and(eq(crosswordAttempts.id, attemptId), eq(crosswordAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "submitted") return { ok: false, error: "Тоглоом дуусаагүй байна." };

    const [cw] = await db
      .select({ title: crosswords.title })
      .from(crosswords)
      .where(and(eq(crosswords.id, attempt.crosswordId), eq(crosswords.organizationId, orgId)))
      .limit(1);

    const placements = await db
      .select({
        id: crosswordPlacements.id,
        question: crosswordQuestions.question,
        clueNumber: crosswordPlacements.clueNumber,
        direction: crosswordPlacements.direction,
        row: crosswordPlacements.row,
        col: crosswordPlacements.col,
        word: crosswordPlacements.word,
      })
      .from(crosswordPlacements)
      .leftJoin(crosswordQuestions, eq(crosswordPlacements.questionId, crosswordQuestions.id))
      .where(and(
        eq(crosswordPlacements.crosswordId, attempt.crosswordId),
        eq(crosswordPlacements.organizationId, orgId),
        eq(crosswordPlacements.placed, true),
      ))
      .orderBy(asc(crosswordPlacements.clueNumber));

    const answerRows = await db
      .select({ placementId: crosswordAnswers.placementId, submittedWord: crosswordAnswers.submittedWord, isCorrect: crosswordAnswers.isCorrect })
      .from(crosswordAnswers)
      .where(and(eq(crosswordAnswers.attemptId, attemptId), eq(crosswordAnswers.organizationId, orgId)));
    const answerMap = new Map(answerRows.map((a) => [a.placementId, a]));

    return {
      ok: true,
      data: {
        attemptId: attempt.id,
        crosswordId: attempt.crosswordId,
        title: cw?.title ?? "",
        startedAt: attempt.startedAt,
        submittedAt: attempt.submittedAt,
        score: attempt.score,
        baseScore: attempt.baseScore,
        timeBonus: attempt.timeBonus,
        correctLettersCount: attempt.correctLettersCount,
        totalLettersCount: attempt.totalLettersCount,
        words: placements.map((p) => {
          const a = answerMap.get(p.id);
          return {
            placementId: p.id,
            question: p.question ?? "(асуулт устгагдсан)",
            clueNumber: p.clueNumber,
            direction: p.direction!,
            row: p.row!,
            col: p.col!,
            word: p.word,
            submittedWord: a?.submittedWord ?? null,
            isCorrect: a?.isCorrect ?? false,
          };
        }),
      },
    };
  } catch (err) {
    console.error("getCrosswordAttemptResult error:", err);
    return { ok: false, error: "Үр дүн татахад алдаа гарлаа." };
  }
}
