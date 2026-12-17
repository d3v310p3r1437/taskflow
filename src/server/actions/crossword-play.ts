"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq, and, or, inArray, asc, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  crosswords, crosswordPlacements, crosswordQuestions, crosswordAttempts, crosswordAnswers,
  crosswordTargets, crosswordParticipants, normalizeCrosswordAudienceType,
} from "@/db/schema/crossword";
import { users } from "@/db/schema/users";
import { requireSession, getSessionOrgId } from "@/lib/rbac";
import { computeCrosswordScore } from "@/lib/crossword/scoring";
import { isCrosswordAudienceMember } from "@/lib/crossword/audience";
import { computeCrosswordPhase, type CrosswordPhase } from "@/lib/crossword/phase";
import { gradeCrosswordAnswers, MAX_SUBMITTED_WORD_LENGTH } from "@/lib/crossword/grading";
import { getCrosswordLeaderboardRows } from "@/lib/crossword/leaderboard";
import { type ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

// startCrosswordAttempt-ийн шинэ attempt үүсгэх замд tx доторх FOR UPDATE дахин
// шалгалт унавал энэ алдаагаар transaction rollback хийгдэж, гадна catch нь Монгол
// мессежийг шууд буцаана.
class CrosswordGuardError extends Error {
  constructor(message: string) { super(message); this.name = "CrosswordGuardError"; }
}

// submitCrosswordAnswers болон autosaveCrosswordAnswers хоёулаа ЯГ ижил хэлбэрийн
// оролт хүлээж авдаг тул нэг схем хуваалцана.
const crosswordAnswersInputSchema = z.object({
  attemptId: z.string().uuid(),
  answers: z.array(z.object({
    placementId: z.string().uuid(),
    value: z.string().max(MAX_SUBMITTED_WORD_LENGTH),
  })).max(500),
});

// ── Public types ───────────────────────────────────────────────

export type MyCrosswordItem = {
  id: string;
  title: string;
  gridRows: number;
  gridCols: number;
  wordCount: number;
  acrossCount: number;
  downCount: number;
  status: "draft" | "published" | "closed";
  phase: CrosswordPhase;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  isJoined: boolean;
  participantCount: number;
  participantNames: string[];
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
    /** null — тоглоом хаагдах хүртэл буруу/хоосон үгийн хариулт нууцлагдана. */
    word: string | null;
    wordLength: number;
    submittedWord: string | null;
    isCorrect: boolean;
  }[];
  answersHidden: boolean;
};

export type CrosswordAttemptLeaderboardEntry = {
  userId:            string;
  name:              string;
  avatarUrl:         string | null;
  score:             number;
  correctWordsCount: number;
  totalWordsCount:   number;
  elapsedSeconds:    number;
  rank:              number;
  isMe:              boolean;
};

// ── getMyCrosswords ──────────────────────────────────────────────

export async function getMyCrosswords(): Promise<ActionResult<MyCrosswordItem[]>> {
  try {
    await requireModule("crossword");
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
        registrationOpensAt: crosswords.registrationOpensAt, registrationClosesAt: crosswords.registrationClosesAt,
      })
      .from(crosswords)
      .where(and(
        eq(crosswords.organizationId, orgId),
        // "published" — хэн ч (шинээр эхлэх боломжтой хүн) харна. Бусад төлөв
        // (closed/draft) — зөвхөн ӨӨРИЙН ATTEMPT-тэй бол харна (дуусгах/үр дүн
        // харах орох цэгээ алдахгүй), эс бол ЖАГСААЛТААС БҮРЭН ХАСАГДАНА
        // (тоглоогүй хэрэглэгчид хаагдсан торыг харах шаардлагагүй).
        or(
          eq(crosswords.status, "published"),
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
    // CW-004: нэгдсэн хүн (үүсгэгч автоматаар нэгддэг) target-д ороогүй ч өөрийн торыг харна.
    const myJoinedIds = scopedIds.length === 0
      ? new Set<string>()
      : new Set(
          (await db
            .select({ crosswordId: crosswordParticipants.crosswordId })
            .from(crosswordParticipants)
            .where(and(
              inArray(crosswordParticipants.crosswordId, scopedIds),
              eq(crosswordParticipants.userId, userId),
              eq(crosswordParticipants.organizationId, orgId),
            ))
          ).map((t) => t.crosswordId),
        );

    const rows = allRows.filter((r) => r.audienceType === "all" || myTargetedIds.has(r.id) || myJoinedIds.has(r.id));
    if (rows.length === 0) return { ok: true, data: [] };
    const crosswordIds = rows.map((r) => r.id);

    const counts = await db
      .select({
        crosswordId: crosswordPlacements.crosswordId,
        wordCount: sql<number>`count(*) filter (where ${crosswordPlacements.placed} = true)::int`,
        acrossCount: sql<number>`count(*) filter (where ${crosswordPlacements.placed} = true and ${crosswordPlacements.direction} = 'across')::int`,
        downCount: sql<number>`count(*) filter (where ${crosswordPlacements.placed} = true and ${crosswordPlacements.direction} = 'down')::int`,
      })
      .from(crosswordPlacements)
      .where(and(
        inArray(crosswordPlacements.crosswordId, crosswordIds),
        eq(crosswordPlacements.organizationId, orgId),
      ))
      .groupBy(crosswordPlacements.crosswordId);
    const countMap = new Map(counts.map((c) => [c.crosswordId, c]));

    // Нэг query-ээр crosswordId бүрийн нэгдсэн хэрэглэгчдийг татна (N+1 биш) — өөрийн
    // "нэгдсэн эсэх" болон бусад хэрэглэгчдэд харуулах нэрсийн жагсаалт хоёуланд нь хэрэглэнэ.
    const participantRows = await db
      .select({
        crosswordId: crosswordParticipants.crosswordId,
        userId: crosswordParticipants.userId,
        lastName: users.lastName,
        firstName: users.firstName,
      })
      .from(crosswordParticipants)
      .innerJoin(users, eq(crosswordParticipants.userId, users.id))
      .where(and(
        inArray(crosswordParticipants.crosswordId, crosswordIds),
        eq(crosswordParticipants.organizationId, orgId),
      ));
    const participantsByCrossword = new Map<string, { userId: string; name: string }[]>();
    for (const p of participantRows) {
      const list = participantsByCrossword.get(p.crosswordId) ?? [];
      list.push({ userId: p.userId, name: `${p.lastName} ${p.firstName}` });
      participantsByCrossword.set(p.crosswordId, list);
    }

    return {
      ok: true,
      data: rows.map((r) => {
        const attempt = attemptMap.get(r.id);
        const c = countMap.get(r.id);
        const participants = participantsByCrossword.get(r.id) ?? [];
        return {
          id: r.id,
          title: r.title,
          gridRows: r.gridRows,
          gridCols: r.gridCols,
          wordCount: c?.wordCount ?? 0,
          acrossCount: c?.acrossCount ?? 0,
          downCount: c?.downCount ?? 0,
          status: r.status as "draft" | "published" | "closed",
          phase: computeCrosswordPhase(r.status, r.registrationOpensAt, r.registrationClosesAt),
          registrationOpensAt: r.registrationOpensAt,
          registrationClosesAt: r.registrationClosesAt,
          isJoined: participants.some((p) => p.userId === userId),
          participantCount: participants.length,
          participantNames: participants.map((p) => p.name),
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
    await requireModule("crossword");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;
    const now     = new Date();

    const [cw] = await db
      .select({
        id: crosswords.id, status: crosswords.status, audienceType: crosswords.audienceType,
        registrationOpensAt: crosswords.registrationOpensAt, registrationClosesAt: crosswords.registrationClosesAt,
      })
      .from(crosswords)
      .where(and(eq(crosswords.id, crosswordId), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };

    // Аль хэдийн эхэлсэн/дуусгасан attempt-тэй хэрэглэгчид status/фаз/join шалгалтыг
    // БҮХЭЛД нь алгасна — зөвхөн ШИНЭ эхлэлтийг хаана, хаагдсан/бүртгэл дахин хаагдсаны
    // дараа ч эхэлсэн оролдлогоо үргэлжлүүлэх/дуусгах боломжтой байх ёстой. Аюулгүй,
    // учир нь crossword_participants мөр (crossword_targets-тэй адил) хэзээ ч
    // засагддаггүй/устгагддаггүй (INSERT ONLY, update/delete action байхгүй) — attempt
    // үүссэн үед нэгдсэн байсан бол одоо ч нэгдсэн хэвээр. Ирээдүйд join-г цуцлах action
    // нэмвэл энэ таамаглалыг дахин харах хэрэгтэй.
    //
    // ЭНД зөвхөн ХУРДАН UX fail-fast — эрх мэдэлтэй шалгалт биш! Энгийн SELECT
    // (READ COMMITTED) closeCrossword-ийн зэрэгцээ COMMIT хийгдээгүй байгаа UPDATE-ийг
    // харахгүй өнгөрч болзошгүй тул (admin яг энэ мөчид хааж байхад шинэ attempt
    // "published" гэж андуурч үүсчихвэл, sweep аль хэдийн дууссан тул энэ attempt
    // мөнхөд in_progress хэвээр үлдэнэ). Жинхэнэ эрх мэдэлтэй шалгалт tx доторх
    // FOR UPDATE дахин уншилт (доор) — closeCrossword-той mutual exclusion үүсгэнэ.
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
      const phase = computeCrosswordPhase(cw.status, cw.registrationOpensAt, cw.registrationClosesAt, now);
      if (phase !== "playing") {
        return { ok: false, error: "Тоглолт хараахан эхлээгүй байна. Эхлээд бүртгүүлнэ үү." };
      }

      // Аудиенс (crossword_targets) ЭНД ШАЛГАХГҮЙ — join хийх мөчид (joinCrossword)
      // isCrosswordAudienceMember аль хэдийн шалгагдсан, crossword_participants мөр нь
      // ЗӨВХӨН аудиенс гишүүнд л үүсдэг тул "нэгдсэн эсэх" шалгалт нь аудиенс шалгалтыг
      // хамарна (convention-crossword-close-expiry.md-ийн "write-once → давхар шалгах
      // шаардлагагүй" зарчмыг crossword_targets-ээс crossword_participants руу өргөтгөв).
      const [participant] = await db
        .select({ id: crosswordParticipants.id })
        .from(crosswordParticipants)
        .where(and(
          eq(crosswordParticipants.crosswordId, crosswordId),
          eq(crosswordParticipants.userId, userId),
          eq(crosswordParticipants.organizationId, orgId),
        ))
        .limit(1);
      if (!participant) return { ok: false, error: "Та энэ үгийн сүлжээнд нэгдээгүй байна." };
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

      // Шинэ attempt үүсгэхээс өмнө crosswords мөрийг FOR UPDATE-ээр ЭРХ МЭДЭЛТЭЙГЭЭР
      // дахин уншина. closeCrossword-ийн transaction яг энэ мөрийг UPDATE-ээр
      // түгждэг тул: аль нэг нь өмнө хүрсэн бол нөгөө нь мөрийг чөлөөлөгдөх хүртэл
      // хүлээгээд ЭЦСИЙН committed төлөвийг харна — цоорхойгүй mutual exclusion.
      //
      // Join (crossword_participants) ЭНД ДАХИН ШАЛГАХГҮЙ — write-once (update/delete
      // action байхгүй) тул tx-ээс ГАДНАХ шалгалт (дээр) хангалттай. Энд дахин шалгавал
      // (global db pool ашигладаг тул) FOR UPDATE цоожийг барьсан хэвээр НЭМЭЛТ pool
      // холболт гуйж, олон хэрэглэгч зэрэг "Тоглох" дархад pool шавхагдах эрсдэлтэй.
      const freshRows = await tx.execute(sql`
        SELECT status, registration_opens_at AS "registrationOpensAt", registration_closes_at AS "registrationClosesAt"
        FROM crosswords
        WHERE id = ${crosswordId} AND organization_id = ${orgId}
        FOR UPDATE
      `);
      // ЧУХАЛ: raw tx.execute() нь Drizzle-ийн typed select-ээс ЯЛГААТАЙГААР timestamptz-ийг
      // Date ОБЪЕКТ БИШ, STRING хэлбэрээр буцаадаг (жишээ "2026-09-01 15:20:22.831+00").
      // computeCrosswordPhase() дотор "now >= registrationClosesAt" харьцуулалт хийхэд Date
      // (тоо болж coerce хийгддэг) ба string (ToNumber → NaN) хоёрыг харьцуулбал ҮРГЭЛЖ FALSE
      // гардаг (NaN-тай ямар ч харьцуулалт false) — фаз хэзээ ч "playing" болж чадахгүй
      // "чимээгүй" алдаа үүсгэдэг байсан. Тиймээс ЗААВАЛ Date-рүү хөрвүүлнэ.
      const rawFreshCw = (freshRows as unknown as {
        status: string; registrationOpensAt: string | null; registrationClosesAt: string | null;
      }[])[0];
      const freshCw = rawFreshCw && {
        status: rawFreshCw.status,
        registrationOpensAt: rawFreshCw.registrationOpensAt ? new Date(rawFreshCw.registrationOpensAt) : null,
        registrationClosesAt: rawFreshCw.registrationClosesAt ? new Date(rawFreshCw.registrationClosesAt) : null,
      };

      // FOR UPDATE-ийн цоожийг хүлээх хугацаанд (closeCrossword-ийн sweep удаж болзошгүй)
      // "now" хуучирч болохгүй тул цоож авсны дараа шинээр авна.
      const txNow = new Date();

      if (!freshCw) throw new CrosswordGuardError("Үгийн сүлжээ олдсонгүй.");
      if (freshCw.status === "closed") throw new CrosswordGuardError("Энэ үгийн сүлжээ хаагдсан байна.");
      if (freshCw.status !== "published") throw new CrosswordGuardError("Үгийн сүлжээ нийтлэгдээгүй байна.");
      if (computeCrosswordPhase(freshCw.status, freshCw.registrationOpensAt, freshCw.registrationClosesAt, txNow) !== "playing") {
        throw new CrosswordGuardError("Тоглолт хараахан эхлээгүй байна. Эхлээд бүртгүүлнэ үү.");
      }

      const [newAttempt] = await tx
        .insert(crosswordAttempts)
        .values({ crosswordId, organizationId: orgId, userId, startedAt: txNow, status: "in_progress" })
        .returning({ id: crosswordAttempts.id });

      return { kind: "new" as const, attemptId: newAttempt.id };
    });

    revalidatePath("/quiz");
    return { ok: true, data: { attemptId: txResult.attemptId, alreadyPlayed: txResult.kind === "already" } };
  } catch (err) {
    if (err instanceof CrosswordGuardError) return { ok: false, error: err.message };
    console.error("startCrosswordAttempt error:", err);
    return { ok: false, error: "Тоглоом эхлүүлэхэд алдаа гарлаа." };
  }
}

// ── joinCrossword ──────────────────────────────────────────────────
// Бүртгэлийн фазад "Нэгдэх" товчоор дуудагдана. UNIQUE(crosswordId, userId) + onConflictDoNothing
// нь давхар дарах/зэрэг дуудалтаас DB талаас атомикаар хамгаалдаг тул нэмэлт advisory
// lock шаардлагагүй (startCrosswordAttempt-ийн attempt-claim шиг race нөхцөл энд байхгүй —
// зөвхөн НЭГ мөр л оршин тогтнож чадна, аль нь эхэлж commit хийсэн нь ялгаа үгүй).

export async function joinCrossword(crosswordId: string): Promise<ActionResult<{ joined: boolean }>> {
  try {
    await requireModule("crossword");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [cw] = await db
      .select({
        id: crosswords.id, status: crosswords.status, audienceType: crosswords.audienceType,
        registrationOpensAt: crosswords.registrationOpensAt, registrationClosesAt: crosswords.registrationClosesAt,
      })
      .from(crosswords)
      .where(and(eq(crosswords.id, crosswordId), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };
    if (cw.status === "closed") return { ok: false, error: "Энэ үгийн сүлжээ хаагдсан байна." };
    if (cw.status !== "published") return { ok: false, error: "Үгийн сүлжээ нийтлэгдээгүй байна." };

    const phase = computeCrosswordPhase(cw.status, cw.registrationOpensAt, cw.registrationClosesAt);
    if (phase === "registration_not_started") return { ok: false, error: "Бүртгэл хараахан эхлээгүй байна." };
    if (phase === "playing") return { ok: false, error: "Бүртгэлийн хугацаа дууссан байна." };

    const isMember = await isCrosswordAudienceMember(orgId, crosswordId, userId, normalizeCrosswordAudienceType(cw.audienceType));
    if (!isMember) return { ok: false, error: "Танд оногдоогүй." };

    await db.insert(crosswordParticipants)
      .values({ crosswordId, organizationId: orgId, userId })
      .onConflictDoNothing({ target: [crosswordParticipants.crosswordId, crosswordParticipants.userId] });

    revalidatePath("/quiz");
    return { ok: true, data: { joined: true } };
  } catch (err) {
    console.error("joinCrossword error:", err);
    return { ok: false, error: "Нэгдэхэд алдаа гарлаа." };
  }
}

// ── getCrosswordPlayGrid ──────────────────────────────────────────
// ЗӨВХӨН унших — тоглох хуудас (RSC) энэ функцийг дуудна. Attempt аль хэдийн
// "in_progress" биш бол алдаа буцаана (тоглогч "Миний тест" хуудас руу буцна).

export async function getCrosswordPlayGrid(attemptId: string): Promise<ActionResult<PlayGrid>> {
  try {
    await requireModule("crossword");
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
    const parsed = crosswordAnswersInputSchema.safeParse({ attemptId, answers });
    if (!parsed.success) return { ok: false, error: "Илгээх өгөгдөл буруу." };
    attemptId = parsed.data.attemptId; // цаашид ЗӨВХӨН валидацилагдсан утгыг ашиглана

    await requireModule("crossword");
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

    const valueByPlacement = new Map(parsed.data.answers.map((a) => [a.placementId, a.value]));
    const { correctLettersCount, totalLettersCount, answers: graded } = gradeCrosswordAnswers(placements, valueByPlacement);
    const answerRows = graded.map((g) => ({ attemptId, organizationId: orgId, ...g }));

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

// ── autosaveCrosswordAnswers ──────────────────────────────────────
// Клиент 5-10 секунд тутам чимээгүй дуудна — зөв эсэхийг ШАЛГАХГҮЙ, зөвхөн тухайн
// үеийн бичсэн утгыг attempt мөр дээрх jsonb снапшотод хадгална (admin гараар хаах
// үед сервер бодит "тухайн үеийн" байдлыг мэдэх зорилготой). submitCrosswordAnswers-ийн
// race-safe onConflictDoNothing логикт огт хүрэхгүй.

export async function autosaveCrosswordAnswers(
  attemptId: string,
  answers: { placementId: string; value: string }[],
): Promise<ActionResult<{ saved: boolean }>> {
  try {
    const parsed = crosswordAnswersInputSchema.safeParse({ attemptId, answers });
    if (!parsed.success) return { ok: false, error: "Autosave өгөгдөл буруу." };

    await requireModule("crossword");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const snapshot = Object.fromEntries(parsed.data.answers.map((a) => [a.placementId, a.value]));

    // Ганц нөхцөлт UPDATE — эзэмшигч + "in_progress" төлөвийг WHERE-д шууд шалгана.
    // 0 мөр шинэчлэгдвэл (submit хийгдсэн/олдохгүй/эзэмшигч биш) чимээгүй saved:false
    // буцаана — алдаа биш.
    const updated = await db
      .update(crosswordAttempts)
      .set({ draftAnswers: snapshot })
      .where(and(
        eq(crosswordAttempts.id, parsed.data.attemptId),
        eq(crosswordAttempts.organizationId, orgId),
        eq(crosswordAttempts.userId, userId),
        eq(crosswordAttempts.status, "in_progress"),
      ))
      .returning({ id: crosswordAttempts.id });

    return { ok: true, data: { saved: updated.length > 0 } };
  } catch (err) {
    console.error("autosaveCrosswordAnswers error:", err);
    return { ok: false, error: "Autosave алдаа." };
  }
}

// ── getCrosswordAttemptResult ─────────────────────────────────────

export async function getCrosswordAttemptResult(attemptId: string): Promise<ActionResult<CrosswordAttemptResult>> {
  try {
    await requireModule("crossword");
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
      .select({ title: crosswords.title, status: crosswords.status })
      .from(crosswords)
      .where(and(eq(crosswords.id, attempt.crosswordId), eq(crosswords.organizationId, orgId)))
      .limit(1);
    // Тоглоом нээлттэй үед буруу/хоосон үгийн зөв хариултыг нууна — эс бол дуусгасан
    // тоглогч бусдад дамжуулж болно (3.5-ын шалгалтаас шилжсэн дүрэм).
    const answersHidden = cw?.status !== "closed";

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
            word: a?.isCorrect || !answersHidden ? p.word : null,
            wordLength: p.word.length,
            submittedWord: a?.submittedWord ?? null,
            isCorrect: a?.isCorrect ?? false,
          };
        }),
        answersHidden,
      },
    };
  } catch (err) {
    console.error("getCrosswordAttemptResult error:", err);
    return { ok: false, error: "Үр дүн татахад алдаа гарлаа." };
  }
}

// ── getCrosswordAttemptLeaderboard ────────────────────────────────
// Тоглогчийн ӨӨРИЙН үр дүнгийн хуудсанд зориулсан leaderboard — crossword:manage
// ШААРДАХГҮЙ (requireSession л хангалттай), учир нь зөвхөн энэ хэрэглэгчийн
// ӨӨРИЙН ХЭДИЙНЭ ДУУСГАСАН crossword-ийн (attemptId-аар баталгаажсан) leaderboard-ыг
// л буцаана. attemptId-г өөр хэрэглэгчийн attempt рүү сольж өгвөл (org доторх ч гэсэн)
// "Хандах эрхгүй" — ингэснээр хэн ч санамсаргүй/зориудаар оролцоогүй crossword-ийнхаа
// leaderboard-ыг харах боломжгүй. Query логик admin-ийн getCrosswordLeaderboard-той
// ХУВААЛЦДАГ (src/lib/crossword/leaderboard.ts).

export async function getCrosswordAttemptLeaderboard(attemptId: string): Promise<ActionResult<CrosswordAttemptLeaderboardEntry[]>> {
  try {
    if (!z.string().uuid().safeParse(attemptId).success) return { ok: false, error: "Оролдлого олдсонгүй." };

    await requireModule("crossword");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    const userId  = session.user.id;

    const [attempt] = await db
      .select({
        crosswordId: crosswordAttempts.crosswordId,
        userId:      crosswordAttempts.userId,
        status:      crosswordAttempts.status,
      })
      .from(crosswordAttempts)
      .where(and(eq(crosswordAttempts.id, attemptId), eq(crosswordAttempts.organizationId, orgId)))
      .limit(1);

    if (!attempt) return { ok: false, error: "Оролдлого олдсонгүй." };
    if (attempt.userId !== userId) return { ok: false, error: "Хандах эрхгүй." };
    if (attempt.status !== "submitted") return { ok: false, error: "Тоглоом дуусаагүй байна." };

    const rows = await getCrosswordLeaderboardRows(orgId, attempt.crosswordId);

    return {
      ok: true,
      data: rows.map((r, i) => ({
        userId:            r.userId,
        name:              `${r.lastName} ${r.firstName}`,
        avatarUrl:         r.avatarUrl,
        score:             r.score,
        correctWordsCount: r.correctWordsCount,
        totalWordsCount:   r.totalWordsCount,
        elapsedSeconds:    r.elapsedSeconds,
        rank:              i + 1,
        isMe:              r.userId === userId,
      })),
    };
  } catch (err) {
    console.error("getCrosswordAttemptLeaderboard error:", err);
    return { ok: false, error: "Тэргүүлэгчдийн жагсаалт татахад алдаа гарлаа." };
  }
}
