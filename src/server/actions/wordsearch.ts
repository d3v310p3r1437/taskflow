"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray, sql, asc, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  wordsearchPuzzles, wordsearchPlacements, wordsearchWords, wordsearchAttempts, wordsearchParticipants, wordsearchFoundWords,
  wordsearchTargets, normalizeWordSearchStatus, normalizeWordSearchLanguage, normalizeWordSearchAudienceType,
  type WordSearchLanguage, type WordSearchStatus, type WordSearchAudienceType,
} from "@/db/schema/wordsearch";
import { orgUnits, positions } from "@/db/schema/organizations";
import { users, userOrgUnits } from "@/db/schema/users";
import { getWordSearchAudienceUserIds } from "@/lib/wordsearch/audience";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { canonicalizeCategory } from "@/lib/wordsearch/normalize";
import { generateWordSearch, type GenerateWord } from "@/lib/wordsearch/generate";
import { computeWordSearchPhase } from "@/lib/wordsearch/phase";
import { computeWordSearchScore } from "@/lib/wordsearch/scoring";
import { wordsearchEmitter } from "@/lib/wordsearch/emitter";
import { getWordSearchLiveLeaderboardRows } from "@/lib/wordsearch/live-leaderboard";
import { zodFieldErrors, type ActionResult } from "./types";
import { puzzleFormSchema, type PuzzleFormInput } from "@/lib/validators/wordsearch";
import { isValidUuid } from "@/lib/wordsearch/util";

// closeWordSearch-ийн tx доторх "claim" (wordsearch_puzzles.status published→closed) race
// алдаж унавал энэ алдаагаар rollback хийгдэж, гадна catch нь Монгол мессежийг буцаана.
class WordSearchCloseConflictError extends Error {
  constructor(message: string) { super(message); this.name = "WordSearchCloseConflictError"; }
}

// Тоглосон хүнтэй эсэхийг шалгах — Үе 3 (wordsearch_attempts). Тоглосон puzzle-ийн
// placement-ийг (regenerate/delete) устгавал wordsearch_found_words.placement_id (RESTRICT)
// зөрчигдөнө — тиймээс ойлгомжтой монгол мессежээр эрт хориглоно (crosswordHasAttempts-тэй
// ижил зарчим; Үе 2-т attempts байгаагүй тул энэ шалгалт хараахан алга байсан).
async function wordsearchHasAttempts(puzzleId: string, orgId: string): Promise<boolean> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(wordsearchAttempts)
    .where(and(eq(wordsearchAttempts.puzzleId, puzzleId), eq(wordsearchAttempts.organizationId, orgId)));
  return (row?.n ?? 0) > 0;
}

// ── Targeting resolution helper ─────────────────────────────────
// crossword.ts-ийн resolveCrosswordTargetUserIds-тэй ижил, "all" ХООСОН массив буцаана —
// wordsearch_targets-д "all" snapshot ХАДГАЛАХГҮЙ (src/lib/wordsearch/audience.ts уншихдаа
// "all"-ийг ДИНАМИКААР тооцоолдог тул).

async function resolveWordSearchTargetUserIds(
  orgId: string,
  audienceType: WordSearchAudienceType,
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

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// ── Public types for UI ────────────────────────────────────────

export type PuzzleListItem = {
  id: string;
  title: string;
  gridRows: number;
  gridCols: number;
  language: WordSearchLanguage;
  status: WordSearchStatus;
  placedCount: number;
  totalCount: number;
  createdAt: Date;
};

export type PuzzlePlacementItem = {
  /** wordsearch_placements.id — key of the live word_progress counts (RM-13). */
  placementId: string;
  wordId: string;
  word: string;
  category: string | null;
  placed: boolean;
  startRow: number | null;
  startCol: number | null;
  dr: number | null;
  dc: number | null;
  skipReason: string | null;
  /** Сангийн тухайн үг тор үүссэний дараа өөрчлөгдсөн (жинхэнэ үг ба торон дэх снапшот зөрсөн) */
  isStale: boolean;
};

export type PuzzleDetail = {
  id: string;
  title: string;
  gridRows: number;
  gridCols: number;
  language: WordSearchLanguage;
  status: WordSearchStatus;
  createdAt: Date;
  gridLetters: string[][];
  placements: PuzzlePlacementItem[];
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  participantCount: number;
  participants: { userId: string; name: string }[];
  audienceType: WordSearchAudienceType;
  /** "all" бол org-ийн идэвхтэй хэрэглэгчийн тоо (dynamic), бусад бол snapshot тоо. */
  targetCount: number;
};

export type WordSearchTargetOption = { id: string; label: string };

// ── createPuzzle ──────────────────────────────────────────────

export async function createPuzzle(
  input: PuzzleFormInput,
): Promise<ActionResult<{ id: string; placedCount: number; totalWords: number }>> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    const parsed = puzzleFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const {
      title, gridRows, gridCols, language, wordCount, registrationOpensAt, registrationClosesAt,
      joinAsParticipant, audienceType, targetIds,
    } = parsed.data;
    const categories = [...new Set(parsed.data.categories.map(canonicalizeCategory).filter(Boolean))];

    const conditions = [
      eq(wordsearchWords.organizationId, orgId),
      eq(wordsearchWords.language, language),
      eq(wordsearchWords.isActive, true),
    ];
    if (categories.length > 0) conditions.push(inArray(wordsearchWords.category, categories));

    const availableRows = await db
      .select({ id: wordsearchWords.id, word: wordsearchWords.wordNormalized })
      .from(wordsearchWords)
      .where(and(...conditions));

    // Текстээр (wordNormalized) dedup — "Бүх ангилал" сонголтоор өөр ангиллын ижил үг
    // хоёр удаа орж болзошгүй (unique constraint нь category-аар давхар тул давхардал
    // зөвшөөрөгддөг). generateWordSearch дотор ижил текст ХАРИН НЭГ л удаа байрлана
    // (REASON_DUPLICATE) тул энд урьдчилан цэвэрлэхгүй бол "хүрэлцэхгүй" алдаа алгасаж,
    // хүсснээс цөөн үгтэй тор гарна.
    const seenWords = new Set<string>();
    const available = availableRows.filter((w) => {
      if (seenWords.has(w.word)) return false;
      seenWords.add(w.word);
      return true;
    });

    if (available.length < wordCount) {
      return {
        ok: false,
        error: `Идэвхтэй үг хүрэлцэхгүй байна: ${available.length} олдлоо, ${wordCount} хэрэгтэй.`,
        fieldErrors: { wordCount: `Одоогоор ${available.length} идэвхтэй үг байна.` },
      };
    }

    const selected = shuffle(available).slice(0, wordCount);
    const words: GenerateWord[] = selected.map((w) => ({ wordId: w.id, word: w.word }));

    const seed = Date.now() ^ Math.floor(Math.random() * 0xffffffff);
    const generated = generateWordSearch(words, gridRows, gridCols, language, seed);
    const wordById = new Map(words.map((w) => [w.wordId, w.word]));

    const targetUserIds = await resolveWordSearchTargetUserIds(orgId, audienceType, targetIds);
    if (audienceType !== "all" && targetUserIds.length === 0) {
      return {
        ok: false,
        error: "Сонгосон хүрээнд идэвхтэй ажилтан олдсонгүй.",
        fieldErrors: { targetIds: "Идэвхтэй ажилтан агуулаагүй байна." },
      };
    }

    const id = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(wordsearchPuzzles)
        .values({
          organizationId: orgId, title, gridRows, gridCols, language, status: "draft",
          gridLetters: generated.grid, createdBy: session.user.id, audienceType,
          registrationOpensAt:  registrationOpensAt  ? new Date(registrationOpensAt)  : null,
          registrationClosesAt: registrationClosesAt ? new Date(registrationClosesAt) : null,
        })
        .returning({ id: wordsearchPuzzles.id });

      if (targetUserIds.length > 0) {
        await tx.insert(wordsearchTargets).values(
          targetUserIds.map((uid) => ({
            puzzleId:       row.id,
            organizationId: orgId,
            userId:         uid,
          })),
        ).onConflictDoNothing();
      }

      // Үүсгэгч админ ЭНЭ тэмцээнд өөрөө оролцохыг сонгосон бол (анхны утга — сонгосон)
      // автоматаар "нэгдсэн" болгоно — эс бол join зөвхөн "registration" фазад л ажилладаг
      // тул дараа санаа өөрчлөгдвөл гараар "Нэгдэх" дарж болно (registration хаагдаагүй бол).
      // ЗӨВХӨН зорилтот хүрээнд багтсан бол — эс бол getMyWordSearches (targeting scoping)
      // тухайн puzzle-ийг харуулахгүй атал wordsearch_participants мөр үлдэж, "оролцогч" тоо
      // болон "Танд оногдоогүй" join-гуард хооронд зөрүү үүсгэнэ.
      const creatorInAudience = audienceType === "all" || targetUserIds.includes(session.user.id);
      if (joinAsParticipant && creatorInAudience) {
        await tx.insert(wordsearchParticipants)
          .values({ puzzleId: row.id, organizationId: orgId, userId: session.user.id })
          .onConflictDoNothing({ target: [wordsearchParticipants.puzzleId, wordsearchParticipants.userId] });
      }

      const placementRows = [
        ...generated.placements.map((p) => ({
          organizationId: orgId,
          puzzleId: row.id,
          wordId: p.wordId,
          placed: true,
          startRow: p.startRow,
          startCol: p.startCol,
          dr: p.dr,
          dc: p.dc,
          word: p.word,
          skipReason: null,
        })),
        ...generated.skipped.map((s) => ({
          organizationId: orgId,
          puzzleId: row.id,
          wordId: s.wordId,
          placed: false,
          startRow: null,
          startCol: null,
          dr: null,
          dc: null,
          word: wordById.get(s.wordId) ?? "",
          skipReason: s.reason,
        })),
      ];
      if (placementRows.length > 0) {
        await tx.insert(wordsearchPlacements).values(placementRows);
      }
      return row.id;
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.created",
      targetType: "wordsearch_puzzle",
      targetId: id,
      targetLabel: title,
      summary: `"${title}" үг олдог автоматаар үүслээ. ${generated.placedCount}/${words.length} үг багтлаа.`,
    });

    revalidatePath("/wordsearch/manage");
    return { ok: true, data: { id, placedCount: generated.placedCount, totalWords: words.length } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үг олдог үүсгэхэд алдаа гарлаа." };
  }
}

// ── regeneratePuzzle ────────────────────────────────────────────
// Анх сонгосон ҮГИЙН ЖАГСААЛТЫГ (bank-аас дахин сонгохгүй, wordsearch_placements-аас
// снапшотоор нь) хадгалж, зөвхөн байршуулалтыг шинэ seed-ээр дахин тооцно.

export async function regeneratePuzzle(
  id: string,
): Promise<ActionResult<{ placedCount: number; totalWords: number }>> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(id)) return { ok: false, error: "Үг олдог олдсонгүй." };

    const [puzzle] = await db
      .select({
        id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status,
        gridRows: wordsearchPuzzles.gridRows, gridCols: wordsearchPuzzles.gridCols, language: wordsearchPuzzles.language,
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };
    if (puzzle.status !== "draft") {
      return { ok: false, error: "Зөвхөн ноорог төлөвт байгаа үг олдогийг дахин үүсгэх боломжтой. Эхлээд ноорог руу буцаана уу." };
    }
    if (await wordsearchHasAttempts(id, orgId)) {
      return { ok: false, error: "Аль хэдийн тоглосон хүн байгаа тул дахин үүсгэх боломжгүй." };
    }

    const existingPlacements = await db
      .select({ wordId: wordsearchPlacements.wordId, word: wordsearchPlacements.word })
      .from(wordsearchPlacements)
      .where(and(eq(wordsearchPlacements.puzzleId, id), eq(wordsearchPlacements.organizationId, orgId)));
    if (existingPlacements.length === 0) return { ok: false, error: "Дахин үүсгэх үг олдсонгүй." };

    // Анх сонгосон ҮГИЙН ЖАГСААЛТ (wordId-аар) хадгалагдана, гэхдээ ТЕКСТИЙГ сангаас
    // ДАХИН уншина — эс бол хэрэглэгч сангийн бичлэгийг засаад "Дахин үүсгэх" дарахад
    // хуучин (stale) снапшот хэвээр үлдэж, анхааруулга хэзээ ч арилахгүй болно.
    const currentWords = await db
      .select({ id: wordsearchWords.id, word: wordsearchWords.wordNormalized })
      .from(wordsearchWords)
      .where(and(
        eq(wordsearchWords.organizationId, orgId),
        inArray(wordsearchWords.id, existingPlacements.map((p) => p.wordId)),
      ));
    const currentWordById = new Map(currentWords.map((w) => [w.id, w.word]));

    const words: GenerateWord[] = existingPlacements.map((p) => ({
      wordId: p.wordId,
      word: currentWordById.get(p.wordId) ?? p.word, // сангаас устсан бол хуучин снапшотоор нөөцлөнө
    }));
    const wordById = new Map(words.map((w) => [w.wordId, w.word]));
    const language = normalizeWordSearchLanguage(puzzle.language);

    const seed = Date.now() ^ Math.floor(Math.random() * 0xffffffff);
    const generated = generateWordSearch(words, puzzle.gridRows, puzzle.gridCols, language, seed);

    await db.transaction(async (tx) => {
      // Хуучин placements-ийг ЭХЛЭЭД устгана, дараа нь шинээр insert хийнэ — эс бол
      // (puzzleId, wordId) UNIQUE constraint зөрчинө.
      await tx.delete(wordsearchPlacements).where(and(
        eq(wordsearchPlacements.puzzleId, id),
        eq(wordsearchPlacements.organizationId, orgId),
      ));

      const placementRows = [
        ...generated.placements.map((p) => ({
          organizationId: orgId,
          puzzleId: id,
          wordId: p.wordId,
          placed: true,
          startRow: p.startRow,
          startCol: p.startCol,
          dr: p.dr,
          dc: p.dc,
          word: p.word,
          skipReason: null,
        })),
        ...generated.skipped.map((s) => ({
          organizationId: orgId,
          puzzleId: id,
          wordId: s.wordId,
          placed: false,
          startRow: null,
          startCol: null,
          dr: null,
          dc: null,
          word: wordById.get(s.wordId) ?? "",
          skipReason: s.reason,
        })),
      ];
      if (placementRows.length > 0) {
        await tx.insert(wordsearchPlacements).values(placementRows);
      }

      await tx.update(wordsearchPuzzles)
        .set({ gridLetters: generated.grid, updatedAt: new Date() })
        .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)));
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.regenerated",
      targetType: "wordsearch_puzzle",
      targetId: id,
      targetLabel: puzzle.title,
      summary: `"${puzzle.title}" дахин үүслээ. ${generated.placedCount}/${words.length} үг багтлаа.`,
    });

    revalidatePath("/wordsearch/manage");
    revalidatePath(`/wordsearch/manage/${id}`);
    return { ok: true, data: { placedCount: generated.placedCount, totalWords: words.length } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Дахин үүсгэхэд алдаа гарлаа." };
  }
}

// ── getPuzzles ──────────────────────────────────────────────────

export async function getPuzzles(): Promise<ActionResult<PuzzleListItem[]>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select({
        id: wordsearchPuzzles.id,
        title: wordsearchPuzzles.title,
        gridRows: wordsearchPuzzles.gridRows,
        gridCols: wordsearchPuzzles.gridCols,
        language: wordsearchPuzzles.language,
        status: wordsearchPuzzles.status,
        createdAt: wordsearchPuzzles.createdAt,
      })
      .from(wordsearchPuzzles)
      .where(eq(wordsearchPuzzles.organizationId, orgId))
      .orderBy(desc(wordsearchPuzzles.createdAt));

    const counts = await db
      .select({
        puzzleId: wordsearchPlacements.puzzleId,
        placedCount: sql<number>`count(*) filter (where ${wordsearchPlacements.placed} = true)::int`,
        totalCount: sql<number>`count(*)::int`,
      })
      .from(wordsearchPlacements)
      .where(eq(wordsearchPlacements.organizationId, orgId))
      .groupBy(wordsearchPlacements.puzzleId);
    const countMap = new Map(counts.map((c) => [c.puzzleId, c]));

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        language: normalizeWordSearchLanguage(r.language),
        status: normalizeWordSearchStatus(r.status),
        placedCount: countMap.get(r.id)?.placedCount ?? 0,
        totalCount: countMap.get(r.id)?.totalCount ?? 0,
      })),
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Жагсаалт татахад алдаа гарлаа." };
  }
}

// ── getPuzzleDetail ───────────────────────────────────────────

export async function getPuzzleDetail(id: string): Promise<ActionResult<PuzzleDetail>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(id)) return { ok: false, error: "Үг олдог олдсонгүй." };

    const [puzzle] = await db
      .select({
        id: wordsearchPuzzles.id,
        title: wordsearchPuzzles.title,
        gridRows: wordsearchPuzzles.gridRows,
        gridCols: wordsearchPuzzles.gridCols,
        language: wordsearchPuzzles.language,
        status: wordsearchPuzzles.status,
        createdAt: wordsearchPuzzles.createdAt,
        gridLetters: wordsearchPuzzles.gridLetters,
        registrationOpensAt: wordsearchPuzzles.registrationOpensAt,
        registrationClosesAt: wordsearchPuzzles.registrationClosesAt,
        audienceType: wordsearchPuzzles.audienceType,
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };

    const audienceType = normalizeWordSearchAudienceType(puzzle.audienceType);
    // Хоёр салаа адил дүрмээр тоолно: одоо ИДЭВХТЭЙ хэрэглэгчийн тоо. Snapshot салаа
    // (units/positions/users) wordsearch_targets-ийг users-тэй join хийж, дараа
    // идэвхгүй болсон ажилтныг тооноос хасна — "all" салаатай ижил семантик.
    const [targetCountRow] = audienceType === "all"
      ? await db
          .select({ n: sql<number>`count(*)::int` })
          .from(users)
          .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
      : await db
          .select({ n: sql<number>`count(*)::int` })
          .from(wordsearchTargets)
          .innerJoin(users, eq(wordsearchTargets.userId, users.id))
          .where(and(
            eq(wordsearchTargets.puzzleId, id),
            eq(wordsearchTargets.organizationId, orgId),
            eq(users.isActive, true),
          ));
    const targetCount = targetCountRow?.n ?? 0;

    const participantRows = await db
      .select({
        userId: wordsearchParticipants.userId,
        lastName: users.lastName,
        firstName: users.firstName,
      })
      .from(wordsearchParticipants)
      .innerJoin(users, eq(wordsearchParticipants.userId, users.id))
      .where(and(eq(wordsearchParticipants.puzzleId, id), eq(wordsearchParticipants.organizationId, orgId)));
    const participants = participantRows.map((p) => ({ userId: p.userId, name: `${p.lastName} ${p.firstName}` }));

    const placements = await db
      .select({
        placementId: wordsearchPlacements.id,
        wordId: wordsearchPlacements.wordId,
        placed: wordsearchPlacements.placed,
        startRow: wordsearchPlacements.startRow,
        startCol: wordsearchPlacements.startCol,
        dr: wordsearchPlacements.dr,
        dc: wordsearchPlacements.dc,
        word: wordsearchPlacements.word,
        skipReason: wordsearchPlacements.skipReason,
        currentCategory: wordsearchWords.category,
        currentWordNormalized: wordsearchWords.wordNormalized,
      })
      .from(wordsearchPlacements)
      .leftJoin(wordsearchWords, eq(wordsearchPlacements.wordId, wordsearchWords.id))
      .where(and(eq(wordsearchPlacements.puzzleId, id), eq(wordsearchPlacements.organizationId, orgId)))
      .orderBy(asc(wordsearchPlacements.word));

    return {
      ok: true,
      data: {
        ...puzzle,
        language: normalizeWordSearchLanguage(puzzle.language),
        status: normalizeWordSearchStatus(puzzle.status),
        gridLetters: puzzle.gridLetters,
        audienceType,
        targetCount,
        participantCount: participants.length,
        participants,
        placements: placements.map((p) => ({
          placementId: p.placementId,
          wordId: p.wordId,
          word: p.word,
          category: p.currentCategory ?? null,
          placed: p.placed,
          startRow: p.startRow,
          startCol: p.startCol,
          dr: p.dr,
          dc: p.dc,
          skipReason: p.skipReason,
          isStale: p.currentWordNormalized !== null && p.currentWordNormalized !== p.word,
        })),
      },
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Дэлгэрэнгүй татахад алдаа гарлаа." };
  }
}

// ── publish / unpublish / delete ───────────────────────────────

export async function publishPuzzle(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(id)) return { ok: false, error: "Үг олдог олдсонгүй." };

    const [puzzle] = await db
      .select({ id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status, audienceType: wordsearchPuzzles.audienceType })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };
    if (puzzle.status === "closed") {
      return { ok: false, error: "Хаагдсан үг олдогийг сэргээх боломжгүй." };
    }
    if (puzzle.status === "published") return { ok: true, data: undefined };

    const [placedRow] = await db
      .select({ n: sql<number>`count(*) filter (where ${wordsearchPlacements.placed} = true)::int` })
      .from(wordsearchPlacements)
      .where(and(eq(wordsearchPlacements.puzzleId, id), eq(wordsearchPlacements.organizationId, orgId)));
    if (!placedRow || placedRow.n === 0) {
      return { ok: false, error: "Дор хаяж 1 үг байрлаагүй тул нийтлэх боломжгүй." };
    }

    await db.update(wordsearchPuzzles).set({ status: "published", updatedAt: new Date() })
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId), eq(wordsearchPuzzles.status, "draft")));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.published",
      targetType: "wordsearch_puzzle",
      targetId: id,
      targetLabel: puzzle.title,
      summary: `"${puzzle.title}" нийтлэгдлээ.`,
    });

    // Хамрагдах ажилтнуудад мэдэгдэнэ (fire-and-forget). "all" audience динамик —
    // нийтэлсний дараа бүртгэгдсэн шинэ ажилтан ч мэдэгдэл авахгүй ч, /quiz жагсаалтад
    // динамикаар харагдана (crossword-ийн publishCrossword-той ижил хэв маяг).
    void (async () => {
      const audience = await getWordSearchAudienceUserIds(orgId, id, puzzle.audienceType);
      await Promise.all(
        audience.map((uid) =>
          notify({
            organizationId: orgId,
            userId:         uid,
            actorId:        session.user.id,
            type:           "wordsearch",
            title:          "Шинэ үг олдог",
            body:           `"${puzzle.title}" үг олдог нийтлэгдлээ.`,
            link:           "/quiz",
          }),
        ),
      );
    })();

    revalidatePath("/wordsearch/manage");
    revalidatePath(`/wordsearch/manage/${id}`);
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Нийтлэхэд алдаа гарлаа." };
  }
}

export async function unpublishPuzzle(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(id)) return { ok: false, error: "Үг олдог олдсонгүй." };

    const [puzzle] = await db
      .select({ id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };
    if (puzzle.status !== "published") {
      return { ok: false, error: "Зөвхөн нийтлэгдсэн үг олдогийг ноорог руу буцаана." };
    }
    // Тоглосон хүнтэй бол ноорог руу БУЦААХГҮЙ — эс бол closeWordSearch (зөвхөн "published"
    // төлөвөөс ажилладаг) татгалзаж, идэвхтэй attempt хэзээ ч автоматаар дуусахгүй үлдэнэ.
    if (await wordsearchHasAttempts(id, orgId)) {
      return { ok: false, error: "Аль хэдийн тоглосон хүн байгаа тул ноорог руу буцаах боломжгүй." };
    }

    await db.update(wordsearchPuzzles).set({ status: "draft", updatedAt: new Date() })
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId), eq(wordsearchPuzzles.status, "published")));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.unpublished",
      targetType: "wordsearch_puzzle",
      targetId: id,
      targetLabel: puzzle.title,
      summary: `"${puzzle.title}" ноорог руу буцлаа.`,
    });

    revalidatePath("/wordsearch/manage");
    revalidatePath(`/wordsearch/manage/${id}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Ноорог руу буцаахад алдаа гарлаа." };
  }
}

export async function deletePuzzle(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(id)) return { ok: false, error: "Үг олдог олдсонгүй." };

    const [puzzle] = await db
      .select({ id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };
    if (puzzle.status !== "draft") {
      return { ok: false, error: "Зөвхөн ноорог төлөвт байгаа үг олдогийг устгах боломжтой. Эхлээд ноорог руу буцаана уу." };
    }
    if (await wordsearchHasAttempts(id, orgId)) {
      return { ok: false, error: "Аль хэдийн тоглосон хүн байгаа тул устгах боломжгүй." };
    }

    await db.delete(wordsearchPuzzles).where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId))); // cascade → placements ч устана

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.deleted",
      targetType: "wordsearch_puzzle",
      targetId: id,
      targetLabel: puzzle.title,
      summary: `"${puzzle.title}" устгагдлаа.`,
    });

    revalidatePath("/wordsearch/manage");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Устгахад алдаа гарлаа." };
  }
}

// ── startWordSearchPlay ───────────────────────────────────────────
// Бүртгэлийн хугацааг (registrationClosesAt) ГАРААР одоо-цаг руу шилжүүлж, тоглолтын
// фазыг эхлүүлнэ — crossword-ийн startCrosswordPlay-тай ЯГ ижил зарчим.

export async function startWordSearchPlay(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(id)) return { ok: false, error: "Үг олдог олдсонгүй." };

    const [puzzle] = await db
      .select({
        id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status,
        registrationOpensAt: wordsearchPuzzles.registrationOpensAt, registrationClosesAt: wordsearchPuzzles.registrationClosesAt,
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };
    if (puzzle.status !== "published") {
      return { ok: false, error: "Зөвхөн нийтлэгдсэн үг олдогт тоглолт эхлүүлэх боломжтой." };
    }
    // ЗӨВХӨН "registration" фазаас "playing" рүү шилжинэ (allow-list) — crossword-ийн ижил
    // сэргийлэлт: "registration_not_started" фазаас шууд эхлүүлбэл registrationClosesAt=now()
    // нь registrationOpensAt-аас өмнө болж, бүртгэлийн фаз хэзээ ч бодитоор ажиллахгүй болно.
    const phase = computeWordSearchPhase(puzzle.status, puzzle.registrationOpensAt, puzzle.registrationClosesAt);
    if (phase !== "registration") {
      return {
        ok: false,
        error: phase === "playing" ? "Тоглолт аль хэдийн эхэлсэн байна." : "Бүртгэл хараахан эхлээгүй байна.",
      };
    }

    const now = new Date();
    await db.update(wordsearchPuzzles).set({ registrationClosesAt: now, updatedAt: now })
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId), eq(wordsearchPuzzles.status, "published")));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.play_started",
      targetType: "wordsearch_puzzle",
      targetId: id,
      targetLabel: puzzle.title,
      summary: `"${puzzle.title}" бүртгэл хаагдаж, тоглолт гараар эхэллээ.`,
    });

    // Нэгдсэн хэрэглэгчдийн аль хэдийн нээлттэй байгаа /quiz хуудсанд "Тоглох" товч
    // рэфрешгүйгээр шууд харагдах ёстой — MyWordSearchList-ийн RegistrationCard (isJoined=true)
    // энэ эвентийг сонсоод router.refresh() дуудна (getMyWordSearches дахин татаж, phase
    // "playing" болсноор PlayableCard рүү шилжинэ).
    wordsearchEmitter.emitToPuzzle(id, { type: "play_started" });

    // Зөвхөн НЭГДСЭН хэрэглэгчдэд мэдэгдэнэ — тэд л одоо тоглож эхлэх боломжтой болсон.
    void (async () => {
      const joined = await db
        .select({ userId: wordsearchParticipants.userId })
        .from(wordsearchParticipants)
        .where(and(eq(wordsearchParticipants.puzzleId, id), eq(wordsearchParticipants.organizationId, orgId)));
      await Promise.all(
        joined.map((p) =>
          notify({
            organizationId: orgId,
            userId:         p.userId,
            actorId:        session.user.id,
            type:           "wordsearch",
            title:          "Тоглолт эхэллээ",
            body:           `"${puzzle.title}" үг олдогийн тоглолт эхэллээ.`,
            link:           "/quiz",
          }),
        ),
      );
    })().catch((err) => console.error("wordsearch play_started notify алдаа:", err));

    revalidatePath("/wordsearch/manage");
    revalidatePath(`/wordsearch/manage/${id}`);
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.error("startWordSearchPlay error:", err);
    return { ok: false, error: "Тоглолт эхлүүлэхэд алдаа гарлаа." };
  }
}

// ── closeWordSearch ───────────────────────────────────────────────
// Crossword-ийн closeCrossword-той ижил race-safe claim + batch finalize хэв маягтай,
// ГЭХДЭЭ ХЯЛБАРШСАН: findWord бүр found_words_count-ыг шууд DB-д бичдэг тул "хадгалсан
// хариултгүй бол албадан дуусгахгүй" (skippedCount) логик ХЭРЭГГҮЙ — идэвхтэй attempt
// БҮРИЙГ (0 олдсон ч гэсэн) аль хэдийн найдвартай хадгалагдсан found_words_count-аар нь
// автоматаар дуусгана.

export async function closeWordSearch(id: string): Promise<ActionResult<{ autoFinishedCount: number }>> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(id)) return { ok: false, error: "Үг олдог олдсонгүй." };

    const [puzzle] = await db
      .select({ id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };
    if (puzzle.status === "closed") return { ok: false, error: "Үг олдог аль хэдийн хаагдсан байна." };
    if (puzzle.status === "draft") return { ok: false, error: "Ноорог төлөвт байгаа үг олдогийг хаах шаардлагагүй." };

    const { autoFinishedCount, notifyTargets } = await db.transaction(async (tx) => {
      // "Хаах" claim — WHERE status="published" нөхцөлт UPDATE. startWordSearchAttempt-ийн
      // tx доторх FOR UPDATE дахин уншилттай mutual exclusion үүсгэдэг яг энэ мөр
      // (crossword-ийн closeCrossword-той ижил хэв маяг).
      const closedRows = await tx.update(wordsearchPuzzles)
        .set({ status: "closed", updatedAt: new Date() })
        .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId), eq(wordsearchPuzzles.status, "published")))
        .returning({ id: wordsearchPuzzles.id });

      if (closedRows.length === 0) {
        const [freshPuzzle] = await tx
          .select({ status: wordsearchPuzzles.status })
          .from(wordsearchPuzzles)
          .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
          .limit(1);
        throw new WordSearchCloseConflictError(
          freshPuzzle?.status === "closed"
            ? "Үг олдог аль хэдийн хаагдсан байна."
            : "Үг олдогийн төлөв өөрчлөгдсөн (жишээ нь ноорог руу буцсан) тул хаах боломжгүй боллоо. Хуудсыг дахин ачаалж шалгана уу.",
        );
      }

      // "Хаах" claim (дээрх UPDATE) амжилттай болсны ДАРАА шинээр авна — startWordSearchAttempt-
      // ийн txNow-той адил зарчим: claim/цоож олгогдохоос ӨМНӨ хүлээсэн хугацаа elapsedSeconds-д
      // хуучирсан цаг болж орохоос сэргийлнэ.
      const now = new Date();

      const activeAttempts = await tx
        .select({
          id: wordsearchAttempts.id, userId: wordsearchAttempts.userId, startedAt: wordsearchAttempts.startedAt,
          foundWordsCount: wordsearchAttempts.foundWordsCount, totalWordsCount: wordsearchAttempts.totalWordsCount,
        })
        .from(wordsearchAttempts)
        .where(and(
          eq(wordsearchAttempts.puzzleId, id),
          eq(wordsearchAttempts.organizationId, orgId),
          eq(wordsearchAttempts.status, "in_progress"),
        ));

      if (activeAttempts.length === 0) {
        return { autoFinishedCount: 0, notifyTargets: [] as { id: string; userId: string }[] };
      }

      const toFinalize = activeAttempts.map((a) => {
        const elapsedSeconds = Math.max(0, (now.getTime() - a.startedAt.getTime()) / 1000);
        const { score } = computeWordSearchScore({
          foundWordsCount: a.foundWordsCount, totalWordsCount: a.totalWordsCount, elapsedSeconds,
        });
        return { attemptId: a.id, userId: a.userId, score };
      });

      // 1 UPDATE...FROM(VALUES) — claim (WHERE status='in_progress') + оноог НЭГ round-trip-д
      // бичнэ (attempt тутамд цуваа UPDATE хийхийн оронд). Хэрэглэгчийн зэрэгцээ
      // submitWordSearchAttempt claim-тай мөргөлдсөн мөр WHERE-д тохирохгүй тул RETURNING-д
      // ирэхгүй (давхар бичихгүй).
      const valuesSql = sql.join(
        toFinalize.map((r) => sql`(${r.attemptId}::uuid, ${r.score}::int)`),
        sql`, `,
      );
      const claimedRes = await tx.execute(sql`
        UPDATE wordsearch_attempts AS wa
        SET status = 'submitted', submitted_at = ${now.toISOString()}::timestamptz, auto_finished = true, score = v.score
        FROM (VALUES ${valuesSql}) AS v(id, score)
        WHERE wa.id = v.id AND wa.organization_id = ${orgId} AND wa.status = 'in_progress'
        RETURNING wa.id AS id, wa.user_id AS "userId"
      `);
      const claimed = claimedRes as unknown as { id: string; userId: string }[];

      return { autoFinishedCount: claimed.length, notifyTargets: claimed };
    });

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.closed",
      targetType: "wordsearch_puzzle",
      targetId: id,
      targetLabel: puzzle.title,
      summary: `"${puzzle.title}" үг олдог хаагдлаа. ${autoFinishedCount} идэвхтэй оролдлогыг автоматаар дуусгаж, оноог тооцов.`,
    });

    if (notifyTargets.length > 0) {
      void (async () => {
        await Promise.all(
          notifyTargets.map(({ id: attemptId, userId }) =>
            notify({
              organizationId: orgId,
              userId,
              actorId: session.user.id,
              type: "wordsearch",
              title: "Оролдлого автоматаар дуусгагдлаа",
              body: `"${puzzle.title}" үг олдог хаагдсан тул одоо хүртэл олсон үгээр оноо автоматаар тогтлоо.`,
              link: `/wordsearch/attempts/${attemptId}`,
            }),
          ),
        );
      })().catch((err) => console.error("wordsearch close notify алдаа:", err));

      // Автоматаар дуусгагдсан оролцогчдын эцсийн оноо бусдын нээлттэй leaderboard панельд
      // шууд хүрэх ёстой (эс бол дараагийн хэн нэгний findWord хүртэл хуучин provisional
      // дүн царцаж үлдэнэ).
      void (async () => {
        const rows = await getWordSearchLiveLeaderboardRows(orgId, id);
        wordsearchEmitter.emitToPuzzle(id, { type: "leaderboard", rows });
      })().catch((err) => console.error("wordsearch close leaderboard broadcast алдаа:", err));
    }

    revalidatePath("/wordsearch/manage");
    revalidatePath(`/wordsearch/manage/${id}`);
    revalidatePath("/quiz");
    return { ok: true, data: { autoFinishedCount } };
  } catch (err) {
    if (err instanceof WordSearchCloseConflictError) return { ok: false, error: err.message };
    if (err instanceof AuthError) throw err;
    console.error("closeWordSearch error:", err);
    return { ok: false, error: "Хаахад алдаа гарлаа." };
  }
}

export async function reopenWordSearch(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(id)) return { ok: false, error: "Үг олдог олдсонгүй." };

    const [puzzle] = await db
      .select({ id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };
    if (puzzle.status !== "closed") return { ok: false, error: "Зөвхөн хаагдсан үг олдогийг дахин нээх боломжтой." };

    await db.update(wordsearchPuzzles).set({ status: "published", updatedAt: new Date() })
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId), eq(wordsearchPuzzles.status, "closed")));

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.reopened",
      targetType: "wordsearch_puzzle",
      targetId: id,
      targetLabel: puzzle.title,
      summary: `"${puzzle.title}" үг олдог дахин нээгдлээ.`,
    });

    revalidatePath("/wordsearch/manage");
    revalidatePath(`/wordsearch/manage/${id}`);
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.error("reopenWordSearch error:", err);
    return { ok: false, error: "Дахин нээхэд алдаа гарлаа." };
  }
}

// ── removeParticipant ───────────────────────────────────────────
// Admin-д бүртгэлийн ФАЗАД (registration) ЛЭВХЭН зөвшөөрнө — тоглолт эхэлсний дараа
// (playing/closed) хасахыг хориглоно, учир нь тухайн хэрэглэгч аль хэдийн attempt
// эхлүүлсэн байж болзошгүй (дунд нь хасах нь found_words/attempts өгөгдлийн зөрчил
// үүсгэнэ — live-quiz-ийн removeParticipant "lobby" фазын хамгаалалттай ижил зарчим).
// Hard delete — ban БИШ, wordsearch_participants write-once boлохоор дахин "Нэгдэх"
// дарж болно (live-quiz lobby kick-ийн "non-persistent" зарчимтай нийцнэ).

export async function removeParticipant(puzzleId: string, userId: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(puzzleId) || !isValidUuid(userId)) return { ok: false, error: "Буруу сонголт." };

    const [puzzle] = await db
      .select({ id: wordsearchPuzzles.id, title: wordsearchPuzzles.title })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };

    // Фазыг унших/шалгах, дараа нь болзолгүй DELETE хийх хоёр алхам ХООРОНД
    // startWordSearchPlay зэрэгцээ ажиллаж болзошгүй (TOCTOU) — closeWordSearch-ийн
    // "conditional UPDATE...WHERE status=" claim хэв маягтай адилаар, computeWordSearchPhase-ийн
    // "registration" тодорхойлолтыг НЭГ атомик DELETE...WHERE EXISTS query-д шингээв.
    const deletedRes = await db.execute(sql`
      DELETE FROM wordsearch_participants p
      WHERE p.puzzle_id = ${puzzleId} AND p.user_id = ${userId} AND p.organization_id = ${orgId}
        AND EXISTS (
          SELECT 1 FROM wordsearch_puzzles q
          WHERE q.id = ${puzzleId} AND q.organization_id = ${orgId} AND q.status = 'published'
            AND (q.registration_opens_at IS NULL OR q.registration_opens_at <= now())
            AND (q.registration_closes_at IS NULL OR q.registration_closes_at > now())
        )
      RETURNING p.id
    `);
    const deleted = deletedRes as unknown as { id: string }[];

    if (deleted.length === 0) {
      // Атомик DELETE 0 мөр буцаасан — аюулгүй байдлын шийдвэр аль хэдийн дээрх нэг
      // query-д гарсан, ЭНД зөвхөн ОЙЛГОМЖТОЙ монгол алдааны мессеж сонгохын тулд
      // (участник байхгүй юу, эсвэл фаз тохирохгүй байна уу) informational дахин унана.
      const [stillParticipant] = await db
        .select({ id: wordsearchParticipants.id })
        .from(wordsearchParticipants)
        .where(and(
          eq(wordsearchParticipants.puzzleId, puzzleId),
          eq(wordsearchParticipants.userId, userId),
          eq(wordsearchParticipants.organizationId, orgId),
        ))
        .limit(1);
      return stillParticipant
        ? { ok: false, error: "Зөвхөн бүртгэлийн үед оролцогчийг хасах боломжтой." }
        : { ok: false, error: "Оролцогч олдсонгүй." };
    }

    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.participant_removed",
      targetType: "wordsearch_puzzle",
      targetId: puzzleId,
      targetLabel: puzzle.title,
      summary: `"${puzzle.title}"-с 1 оролцогч хасагдлаа.`,
    });

    wordsearchEmitter.emitToPuzzle(puzzleId, { type: "participant_removed", userId });

    revalidatePath(`/wordsearch/manage/${puzzleId}`);
    revalidatePath("/quiz");
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.error("removeParticipant error:", err);
    return { ok: false, error: "Хасахад алдаа гарлаа." };
  }
}

// ── getWordSearchTargetOptions ───────────────────────────────────
// crossword.ts-ийн getCrosswordTargetOptions()-той ижил query, гэхдээ эрхийн шалгалт өөр
// (wordsearch:manage) тул тусдаа функц — self-contained зарчимд нийцнэ.

export async function getWordSearchTargetOptions(): Promise<ActionResult<{
  units:     WordSearchTargetOption[];
  positions: WordSearchTargetOption[];
  users:     WordSearchTargetOption[];
}>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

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
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Өгөгдөл татахад алдаа гарлаа." };
  }
}

// ── getParticipantFoundWords (RM-13) ─────────────────────────────
// Admin live view: the words one player has found so far, in the order found. Positions are
// not returned (the word list is public to players anyway — RM-12; coordinates are not).

export type ParticipantFoundWord = { placementId: string; word: string; foundAt: Date };

export async function getParticipantFoundWords(
  puzzleId: string,
  userId: string,
): Promise<ActionResult<ParticipantFoundWord[]>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(puzzleId) || !isValidUuid(userId)) return { ok: false, error: "Буруу сонголт." };

    const rows = await db
      .select({
        placementId: wordsearchFoundWords.placementId,
        word:        wordsearchPlacements.word,
        foundAt:     wordsearchFoundWords.foundAt,
      })
      .from(wordsearchFoundWords)
      .innerJoin(wordsearchAttempts, eq(wordsearchAttempts.id, wordsearchFoundWords.attemptId))
      .innerJoin(wordsearchPlacements, eq(wordsearchPlacements.id, wordsearchFoundWords.placementId))
      .where(and(
        eq(wordsearchAttempts.puzzleId, puzzleId),
        eq(wordsearchAttempts.userId, userId),
        eq(wordsearchAttempts.organizationId, orgId),
        eq(wordsearchFoundWords.organizationId, orgId),
      ))
      .orderBy(asc(wordsearchFoundWords.foundAt));
    return { ok: true, data: rows };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.error("getParticipantFoundWords error:", err);
    return { ok: false, error: "Мэдээлэл ачаалахад алдаа гарлаа." };
  }
}
