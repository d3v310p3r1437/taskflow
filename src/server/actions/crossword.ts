"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray, sql, asc, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  crosswords, crosswordPlacements, crosswordQuestions, crosswordAttempts, crosswordTargets,
  normalizeCrosswordAudienceType, type CrosswordAudienceType,
} from "@/db/schema/crossword";
import { users, userOrgUnits } from "@/db/schema/users";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { getCrosswordAudienceUserIds } from "@/lib/crossword/audience";
import { generateCrossword, computeAutoSelectionParams, type GenerateWord } from "@/lib/crossword/generate";
import { zodFieldErrors, type ActionResult } from "./types";
import { crosswordFormSchema, type CrosswordFormInput } from "@/lib/validators/crossword";

const MIN_WORDS_REQUIRED = 2;

// Тоглосон хүнтэй эсэхийг шалгах — Үе 3 (crossword_attempts). Тоглосон crossword-ийн
// placement-ийг (regenerate/delete) устгавал crossword_answers.placement_id (RESTRICT)
// зөрчигдөнө — тиймээс ойлгомжтой монгол мессежээр эрт хориглоно.
async function crosswordHasAttempts(crosswordId: string, orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(crosswordAttempts)
    .where(and(eq(crosswordAttempts.crosswordId, crosswordId), eq(crosswordAttempts.organizationId, orgId)));
  return (row?.n ?? 0) > 0;
}

// ── Public types for UI ────────────────────────────────────────

export type CrosswordListItem = {
  id: string;
  title: string;
  gridRows: number;
  gridCols: number;
  status: string;
  placedCount: number;
  totalCount: number;
  createdAt: Date;
};

export type PlacementItem = {
  questionId: string;
  question: string;
  answer: string;
  placed: boolean;
  row: number | null;
  col: number | null;
  direction: string | null;
  word: string;
  clueNumber: number | null;
  skipReason: string | null;
  /** Асуултын хариулт тор үүссэний дараа өөрчлөгдсөн (жинхэнэ үсэг ба торон дэх үсэг зөрсөн) */
  isStale: boolean;
};

export type CrosswordDetail = {
  id: string;
  title: string;
  gridRows: number;
  gridCols: number;
  status: string;
  createdAt: Date;
  placements: PlacementItem[];
  audienceType: CrosswordAudienceType;
  /** "all" бол org-ийн идэвхтэй хэрэглэгчийн тоо (dynamic), бусад бол snapshot тоо. */
  targetCount: number;
  availableFrom: Date | null;
  availableTo: Date | null;
};

export type CrosswordTargetOption = { id: string; label: string };

// ── Targeting resolution helper ─────────────────────────────────
// quiz.ts-ийн resolveTargetUserIds-тэй ижил, гэхдээ "all" ХООСОН массив буцаана —
// crossword_targets-д "all" snapshot ХАДГАЛАХГҮЙ (src/lib/crossword/audience.ts
// уншихдаа "all"-ийг ДИНАМИКААР тооцоолдог тул).

async function resolveCrosswordTargetUserIds(
  orgId: string,
  audienceType: CrosswordAudienceType,
  targetIds: string[],
): Promise<string[]> {
  if (audienceType === "all") return [];
  const ids = [...new Set(targetIds)];
  if (ids.length === 0) return [];

  if (audienceType === "users") {
    const rows = await db
      .select({ id: users.id })
      .from(users)
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        inArray(users.id, ids),
      ));
    return rows.map((r) => r.id);
  }

  if (audienceType === "units") {
    const rows = await db
      .selectDistinct({ userId: userOrgUnits.userId })
      .from(userOrgUnits)
      .innerJoin(users, eq(userOrgUnits.userId, users.id))
      .where(and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        inArray(userOrgUnits.orgUnitId, ids),
      ));
    return rows.map((r) => r.userId);
  }

  // positions
  const rows = await db
    .selectDistinct({ userId: userOrgUnits.userId })
    .from(userOrgUnits)
    .innerJoin(users, eq(userOrgUnits.userId, users.id))
    .where(and(
      eq(users.organizationId, orgId),
      eq(users.isActive, true),
      inArray(userOrgUnits.positionId, ids),
    ));
  return rows.map((r) => r.userId);
}

// ── Internal helper: автоматаар асуулт сонгох ─────────────────────
// Хэрэглэгч гараар сонгохгүй — сангаас идэвхтэй, тор хэмжээнд БАГТАХ БОЛОМЖТОЙ
// (урт нь max(gridRows,gridCols)-с ихгүй) асуултуудыг татна. Хэдэн асуулт өгөхийг
// grid-ийн ТАЛБАЙД тохируулж тооцно (жижиг тор олон асуулт өгсөн ч илүү сайн
// generate хийхгүй — зөвхөн "N-с M алгассан" мэт хэт бага хэмнэлт харагдуулна).
// Мөн богино/дунд урттай (тор-той харьцангуй) үгсийг илүүд үзнэ — урт үг тор дэвсгэрт
// зай их эзэлж, бусад үгтэй огтлолцох магадлал багатай тул. Эмпирикээр (бодит 500
// асуултаар, 10x10-25x25 торуудаар) баталгаажуулсан: ~41-47% дүүргэлт тогтвортой.

async function autoSelectWords(orgId: string, gridRows: number, gridCols: number): Promise<
  { ok: true; data: GenerateWord[] } | { ok: false; error: string }
> {
  const maxDim = Math.max(gridRows, gridCols);
  const { targetCount, preferredMaxLen } = computeAutoSelectionParams(gridRows, gridCols);

  const rows = await db
    .select({ id: crosswordQuestions.id, answerNormalized: crosswordQuestions.answerNormalized })
    .from(crosswordQuestions)
    .where(and(eq(crosswordQuestions.organizationId, orgId), eq(crosswordQuestions.isActive, true)));

  const fitting = rows.filter((r) => r.answerNormalized.length > 0 && r.answerNormalized.length <= maxDim);
  if (fitting.length < MIN_WORDS_REQUIRED) {
    return { ok: false, error: "Сан дахь асуулт хүрэлцэхгүй байна, эхлээд илүү асуулт нэмнэ үү." };
  }

  const core = fitting.filter((r) => r.answerNormalized.length <= preferredMaxLen);
  const rest = fitting.filter((r) => r.answerNormalized.length > preferredMaxLen);

  function shuffle<T>(arr: T[]): T[] {
    const out = arr.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [out[i], out[j]] = [out[j], out[i]];
    }
    return out;
  }

  let selected = shuffle(core).slice(0, targetCount);
  if (selected.length < targetCount) {
    selected = selected.concat(shuffle(rest).slice(0, targetCount - selected.length));
  }

  return {
    ok: true,
    data: selected.map((r) => ({ questionId: r.id, word: r.answerNormalized })),
  };
}

// ── createCrossword ────────────────────────────────────────────

export async function createCrossword(
  input: CrosswordFormInput,
): Promise<ActionResult<{ id: string; placedCount: number; totalWords: number }>> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();
    const parsed = crosswordFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { title, gridRows, gridCols, audienceType, targetIds, availableFrom, availableTo } = parsed.data;

    const selected = await autoSelectWords(orgId, gridRows, gridCols);
    if (!selected.ok) return { ok: false, error: selected.error };
    const words = selected.data;

    const seed = Date.now() ^ Math.floor(Math.random() * 0xffffffff);
    const generated = generateCrossword(words, gridRows, gridCols, seed);
    const wordById = new Map(words.map((w) => [w.questionId, w.word]));

    const targetUserIds = await resolveCrosswordTargetUserIds(orgId, audienceType, targetIds);
    if (audienceType !== "all" && targetUserIds.length === 0) {
      return {
        ok: false,
        error: "Сонгосон хүрээнд идэвхтэй ажилтан олдсонгүй.",
        fieldErrors: { targetIds: "Идэвхтэй ажилтан агуулаагүй байна." },
      };
    }

    const id = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(crosswords)
        .values({
          organizationId: orgId, title, gridRows, gridCols, status: "draft", audienceType, createdBy: session.user.id,
          availableFrom: availableFrom ? new Date(availableFrom) : null,
          availableTo:   availableTo   ? new Date(availableTo)   : null,
        })
        .returning({ id: crosswords.id });

      if (targetUserIds.length > 0) {
        await tx.insert(crosswordTargets).values(
          targetUserIds.map((uid) => ({
            crosswordId:    row.id,
            organizationId: orgId,
            userId:         uid,
          })),
        ).onConflictDoNothing();
      }

      const placementRows = [
        ...generated.placements.map((p) => ({
          organizationId: orgId,
          crosswordId: row.id,
          questionId: p.questionId,
          placed: true,
          row: p.row,
          col: p.col,
          direction: p.direction,
          word: p.word,
          clueNumber: p.clueNumber,
          skipReason: null,
        })),
        ...generated.skipped.map((s) => ({
          organizationId: orgId,
          crosswordId: row.id,
          questionId: s.questionId,
          placed: false,
          row: null,
          col: null,
          direction: null,
          word: wordById.get(s.questionId) ?? "",
          clueNumber: null,
          skipReason: s.reason,
        })),
      ];
      if (placementRows.length > 0) {
        await tx.insert(crosswordPlacements).values(placementRows);
      }
      return row.id;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "crossword.created",
      targetType: "crossword",
      targetId: id,
      targetLabel: title,
      summary: `"${title}" үгийн сүлжээ автоматаар үүслээ. ${generated.placedCount} үг багтлаа.`,
    });

    revalidatePath("/crossword/manage");
    return { ok: true, data: { id, placedCount: generated.placedCount, totalWords: words.length } };
  } catch {
    return { ok: false, error: "Үгийн сүлжээ үүсгэхэд алдаа гарлаа." };
  }
}

// ── regenerateCrossword ────────────────────────────────────────

export async function regenerateCrossword(
  crosswordId: string,
): Promise<ActionResult<{ placedCount: number; totalWords: number }>> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [cw] = await db
      .select({ id: crosswords.id, gridRows: crosswords.gridRows, gridCols: crosswords.gridCols, title: crosswords.title, status: crosswords.status })
      .from(crosswords)
      .where(and(eq(crosswords.id, crosswordId), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };
    if (cw.status !== "draft") {
      return { ok: false, error: "Зөвхөн ноорог төлөвт байгаа үгийн сүлжээг дахин үүсгэх боломжтой. Эхлээд ноорог руу буцаана уу." };
    }
    if (await crosswordHasAttempts(crosswordId, orgId)) {
      return { ok: false, error: "Аль хэдийн тоглосон хүн байгаа тул дахин үүсгэх боломжгүй." };
    }

    // Дахин үүсгэхэд сангаас ШИНЭЭР санамсаргүй сонголт хийнэ (сангийн өөрчлөлт —
    // нэмэгдсэн/идэвхгүй болсон асуулт — автоматаар тусгагдана).
    const selected = await autoSelectWords(orgId, cw.gridRows, cw.gridCols);
    if (!selected.ok) return { ok: false, error: selected.error };
    const words = selected.data;

    const seed = Date.now() ^ Math.floor(Math.random() * 0xffffffff);
    const generated = generateCrossword(words, cw.gridRows, cw.gridCols, seed);
    const wordById = new Map(words.map((w) => [w.questionId, w.word]));

    await db.transaction(async (tx) => {
      // Хуучин placements-ийг ЭХЛЭЭД устгана, дараа нь шинээр insert хийнэ — эс бол
      // (crosswordId, questionId) UNIQUE constraint зөрчинө.
      await tx.delete(crosswordPlacements).where(and(
        eq(crosswordPlacements.crosswordId, crosswordId),
        eq(crosswordPlacements.organizationId, orgId),
      ));

      const placementRows = [
        ...generated.placements.map((p) => ({
          organizationId: orgId,
          crosswordId,
          questionId: p.questionId,
          placed: true,
          row: p.row,
          col: p.col,
          direction: p.direction,
          word: p.word,
          clueNumber: p.clueNumber,
          skipReason: null,
        })),
        ...generated.skipped.map((s) => ({
          organizationId: orgId,
          crosswordId,
          questionId: s.questionId,
          placed: false,
          row: null,
          col: null,
          direction: null,
          word: wordById.get(s.questionId) ?? "",
          clueNumber: null,
          skipReason: s.reason,
        })),
      ];
      if (placementRows.length > 0) {
        await tx.insert(crosswordPlacements).values(placementRows);
      }
      await tx.update(crosswords).set({ updatedAt: new Date() }).where(and(
        eq(crosswords.id, crosswordId),
        eq(crosswords.organizationId, orgId),
      ));
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "crossword.regenerated",
      targetType: "crossword",
      targetId: crosswordId,
      targetLabel: cw.title,
      summary: `"${cw.title}" дахин үүслээ. ${generated.placedCount} үг багтлаа.`,
    });

    revalidatePath("/crossword/manage");
    revalidatePath(`/crossword/manage/${crosswordId}`);
    return { ok: true, data: { placedCount: generated.placedCount, totalWords: words.length } };
  } catch {
    return { ok: false, error: "Дахин үүсгэхэд алдаа гарлаа." };
  }
}

// ── getCrosswords ──────────────────────────────────────────────

export async function getCrosswords(): Promise<ActionResult<CrosswordListItem[]>> {
  try {
    await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select({
        id: crosswords.id,
        title: crosswords.title,
        gridRows: crosswords.gridRows,
        gridCols: crosswords.gridCols,
        status: crosswords.status,
        createdAt: crosswords.createdAt,
      })
      .from(crosswords)
      .where(eq(crosswords.organizationId, orgId))
      .orderBy(desc(crosswords.createdAt));

    const counts = await db
      .select({
        crosswordId: crosswordPlacements.crosswordId,
        placedCount: sql<number>`count(*) filter (where ${crosswordPlacements.placed} = true)::int`,
        totalCount: sql<number>`count(*)::int`,
      })
      .from(crosswordPlacements)
      .where(eq(crosswordPlacements.organizationId, orgId))
      .groupBy(crosswordPlacements.crosswordId);
    const countMap = new Map(counts.map((c) => [c.crosswordId, c]));

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        placedCount: countMap.get(r.id)?.placedCount ?? 0,
        totalCount: countMap.get(r.id)?.totalCount ?? 0,
      })),
    };
  } catch {
    return { ok: false, error: "Жагсаалт татахад алдаа гарлаа." };
  }
}

// ── getCrosswordDetail ─────────────────────────────────────────

export async function getCrosswordDetail(id: string): Promise<ActionResult<CrosswordDetail>> {
  try {
    await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [cw] = await db
      .select({
        id: crosswords.id,
        title: crosswords.title,
        gridRows: crosswords.gridRows,
        gridCols: crosswords.gridCols,
        status: crosswords.status,
        createdAt: crosswords.createdAt,
        audienceType: crosswords.audienceType,
        availableFrom: crosswords.availableFrom,
        availableTo: crosswords.availableTo,
      })
      .from(crosswords)
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };

    const audienceType = normalizeCrosswordAudienceType(cw.audienceType);
    // Хоёр салаа адил дүрмээр тоолно: одоо ИДЭВХТЭЙ хэрэглэгчийн тоо. Snapshot салаа
    // (units/positions/users) crossword_targets-ийг users-тэй join хийж, дараа
    // идэвхгүй болсон ажилтныг тооноос хасна — "all" салаатай ижил семантик.
    const [targetCountRow] = audienceType === "all"
      ? await db
          .select({ n: sql<number>`count(*)::int` })
          .from(users)
          .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      : await db
          .select({ n: sql<number>`count(*)::int` })
          .from(crosswordTargets)
          .innerJoin(users, eq(crosswordTargets.userId, users.id))
          .where(and(
            eq(crosswordTargets.crosswordId, id),
            eq(crosswordTargets.organizationId, orgId),
            eq(users.isActive, true),
          ));
    const targetCount = targetCountRow?.n ?? 0;

    const placements = await db
      .select({
        questionId: crosswordPlacements.questionId,
        question: crosswordQuestions.question,
        answer: crosswordQuestions.answer,
        answerNormalized: crosswordQuestions.answerNormalized,
        placed: crosswordPlacements.placed,
        row: crosswordPlacements.row,
        col: crosswordPlacements.col,
        direction: crosswordPlacements.direction,
        word: crosswordPlacements.word,
        clueNumber: crosswordPlacements.clueNumber,
        skipReason: crosswordPlacements.skipReason,
      })
      .from(crosswordPlacements)
      .leftJoin(crosswordQuestions, eq(crosswordPlacements.questionId, crosswordQuestions.id))
      .where(and(eq(crosswordPlacements.crosswordId, id), eq(crosswordPlacements.organizationId, orgId)))
      .orderBy(asc(crosswordPlacements.clueNumber));

    return {
      ok: true,
      data: {
        ...cw,
        audienceType,
        targetCount,
        placements: placements.map((p) => ({
          questionId: p.questionId,
          question: p.question ?? "(асуулт устгагдсан)",
          answer: p.answer ?? p.word,
          placed: p.placed,
          row: p.row,
          col: p.col,
          direction: p.direction,
          word: p.word,
          clueNumber: p.clueNumber,
          skipReason: p.skipReason,
          isStale: p.answerNormalized !== null && p.answerNormalized !== p.word,
        })),
      },
    };
  } catch {
    return { ok: false, error: "Дэлгэрэнгүй татахад алдаа гарлаа." };
  }
}

// ── publish / unpublish / delete ───────────────────────────────

export async function publishCrossword(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [cw] = await db
      .select({ id: crosswords.id, title: crosswords.title, audienceType: crosswords.audienceType, status: crosswords.status })
      .from(crosswords)
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };
    if (cw.status === "closed") {
      return { ok: false, error: "Хаагдсан үгийн сүлжээг \"Дахин нээх\"-ээр сэргээнэ үү." };
    }
    if (cw.status === "published") {
      return { ok: true, data: undefined };
    }

    const [placedRow] = await db
      .select({ n: sql<number>`count(*) filter (where ${crosswordPlacements.placed} = true)::int` })
      .from(crosswordPlacements)
      .where(and(eq(crosswordPlacements.crosswordId, id), eq(crosswordPlacements.organizationId, orgId)));
    if (!placedRow || placedRow.n === 0) {
      return { ok: false, error: "Дор хаяж 1 үг байрлаагүй тул нийтлэх боломжгүй." };
    }

    await db.update(crosswords).set({ status: "published", updatedAt: new Date() })
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId), eq(crosswords.status, "draft")));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "crossword.published",
      targetType: "crossword",
      targetId: id,
      targetLabel: cw.title,
      summary: `"${cw.title}" нийтлэгдлээ.`,
    });

    // Хамрагдах ажилтнуудад мэдэгдэнэ (fire-and-forget). "all" audience динамик —
    // нийтэлсний дараа бүртгэгдсэн шинэ ажилтан ч мэдэгдэл авахгүй ч, /quiz
    // жагсаалтад динамикаар харагдана (quiz.ts-ийн publishQuiz-тэй ижил хэв маяг).
    void (async () => {
      const audience = await getCrosswordAudienceUserIds(orgId, id, cw.audienceType);
      await Promise.all(
        audience.map((uid) =>
          notify({
            organizationId: orgId,
            userId:         uid,
            actorId:        session.user.id,
            type:           "crossword",
            title:          "Шинэ үгийн сүлжээ",
            body:           `"${cw.title}" үгийн сүлжээ нийтлэгдлээ.`,
            link:           "/quiz",
          }),
        ),
      );
    })();

    revalidatePath("/crossword/manage");
    revalidatePath(`/crossword/manage/${id}`);
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Нийтлэхэд алдаа гарлаа." };
  }
}

export async function unpublishCrossword(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [cw] = await db
      .select({ id: crosswords.id, title: crosswords.title, status: crosswords.status })
      .from(crosswords)
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };
    if (cw.status !== "published") {
      return { ok: false, error: "Зөвхөн нийтлэгдсэн үгийн сүлжээг ноорог руу буцаана." };
    }

    await db.update(crosswords).set({ status: "draft", updatedAt: new Date() })
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId), eq(crosswords.status, "published")));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "crossword.unpublished",
      targetType: "crossword",
      targetId: id,
      targetLabel: cw.title,
      summary: `"${cw.title}" ноорог руу буцлаа.`,
    });

    revalidatePath("/crossword/manage");
    revalidatePath(`/crossword/manage/${id}`);
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Ноорог руу буцаахад алдаа гарлаа." };
  }
}

export async function closeCrossword(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [cw] = await db
      .select({ id: crosswords.id, title: crosswords.title, status: crosswords.status })
      .from(crosswords)
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };
    if (cw.status === "closed") return { ok: false, error: "Үгийн сүлжээ аль хэдийн хаагдсан байна." };
    if (cw.status === "draft") return { ok: false, error: "Ноорог төлөвт байгаа үгийн сүлжээг хаах шаардлагагүй." };

    await db.update(crosswords).set({ status: "closed", updatedAt: new Date() })
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId), eq(crosswords.status, "published")));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "crossword.closed",
      targetType: "crossword",
      targetId: id,
      targetLabel: cw.title,
      summary: `"${cw.title}" үгийн сүлжээ хаагдлаа.`,
    });

    revalidatePath("/crossword/manage");
    revalidatePath(`/crossword/manage/${id}`);
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Хаахад алдаа гарлаа." };
  }
}

export async function reopenCrossword(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [cw] = await db
      .select({ id: crosswords.id, title: crosswords.title, status: crosswords.status })
      .from(crosswords)
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };
    if (cw.status !== "closed") return { ok: false, error: "Зөвхөн хаагдсан үгийн сүлжээг дахин нээх боломжтой." };

    await db.update(crosswords).set({ status: "published", updatedAt: new Date() })
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId), eq(crosswords.status, "closed")));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "crossword.reopened",
      targetType: "crossword",
      targetId: id,
      targetLabel: cw.title,
      summary: `"${cw.title}" үгийн сүлжээ дахин нээгдлээ.`,
    });

    revalidatePath("/crossword/manage");
    revalidatePath(`/crossword/manage/${id}`);
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Дахин нээхэд алдаа гарлаа." };
  }
}

export async function deleteCrossword(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const [cw] = await db
      .select({ id: crosswords.id, title: crosswords.title, status: crosswords.status })
      .from(crosswords)
      .where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId)))
      .limit(1);
    if (!cw) return { ok: false, error: "Үгийн сүлжээ олдсонгүй." };
    if (cw.status !== "draft") {
      return { ok: false, error: "Зөвхөн ноорог төлөвт байгаа үгийн сүлжээг устгах боломжтой. Эхлээд ноорог руу буцаана уу." };
    }
    if (await crosswordHasAttempts(id, orgId)) {
      return { ok: false, error: "Аль хэдийн тоглосон хүн байгаа тул устгах боломжгүй." };
    }

    await db.delete(crosswords).where(and(eq(crosswords.id, id), eq(crosswords.organizationId, orgId))); // cascade → placements ч устана

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "crossword.deleted",
      targetType: "crossword",
      targetId: id,
      targetLabel: cw.title,
      summary: `"${cw.title}" устгагдлаа.`,
    });

    revalidatePath("/crossword/manage");
    return { ok: true, data: undefined };
  } catch {
    return { ok: false, error: "Устгахад алдаа гарлаа." };
  }
}

// ── getCrosswordTargetOptions ───────────────────────────────────
// quiz.ts-ийн getTargetOptions()-той ижил query, гэхдээ эрхийн шалгалт өөр
// (crossword:manage) тул тусдаа функц — self-contained зарчимд нийцнэ.

export async function getCrosswordTargetOptions(): Promise<ActionResult<{
  units:     CrosswordTargetOption[];
  positions: CrosswordTargetOption[];
  users:     CrosswordTargetOption[];
}>> {
  try {
    await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const { orgUnits, positions } = await import("@/db/schema/organizations");

    const [unitRows, posRows, userRows] = await Promise.all([
      db
        .select({ id: orgUnits.id, label: orgUnits.name })
        .from(orgUnits)
        .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
        .orderBy(asc(orgUnits.name)),
      db
        .select({ id: positions.id, label: positions.name })
        .from(positions)
        .where(eq(positions.organizationId, orgId))
        .orderBy(asc(positions.name)),
      db
        .select({
          id:    users.id,
          label: sql<string>`concat(${users.lastName}, ' ', ${users.firstName})`.as("label"),
        })
        .from(users)
        .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
        .orderBy(asc(users.lastName), asc(users.firstName)),
    ]);

    return { ok: true, data: { units: unitRows, positions: posRows, users: userRows } };
  } catch {
    return { ok: false, error: "Өгөгдөл татахад алдаа гарлаа." };
  }
}
