"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray, sql, asc, desc } from "drizzle-orm";
import { db } from "@/db";
import {
  wordsearchPuzzles, wordsearchPlacements, wordsearchWords,
  normalizeWordSearchStatus, normalizeWordSearchLanguage,
  type WordSearchLanguage, type WordSearchStatus,
} from "@/db/schema/wordsearch";
import { requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { canonicalizeCategory } from "@/lib/wordsearch/normalize";
import { generateWordSearch, type GenerateWord } from "@/lib/wordsearch/generate";
import { zodFieldErrors, type ActionResult } from "./types";
import { puzzleFormSchema, type PuzzleFormInput } from "@/lib/validators/wordsearch";

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Буруу форматтай id-г Postgres руу давуулахгүй (22P02 алдаа + консол шуугиан) — эрт
// ойлгомжтой "олдсонгүй" мессежээр буцаана.
function isValidUuid(id: string): boolean {
  return UUID_RE.test(id);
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
};

// ── createPuzzle ──────────────────────────────────────────────

export async function createPuzzle(
  input: PuzzleFormInput,
): Promise<ActionResult<{ id: string; placedCount: number; totalWords: number }>> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    const parsed = puzzleFormSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };

    const { title, gridRows, gridCols, language, wordCount } = parsed.data;
    const category = parsed.data.category ? canonicalizeCategory(parsed.data.category) : undefined;

    const conditions = [
      eq(wordsearchWords.organizationId, orgId),
      eq(wordsearchWords.language, language),
      eq(wordsearchWords.isActive, true),
    ];
    if (category) conditions.push(eq(wordsearchWords.category, category));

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

    const id = await db.transaction(async (tx) => {
      const [row] = await tx
        .insert(wordsearchPuzzles)
        .values({
          organizationId: orgId, title, gridRows, gridCols, language, status: "draft",
          gridLetters: generated.grid, createdBy: session.user.id,
        })
        .returning({ id: wordsearchPuzzles.id });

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
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, id), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: "Үг олдог олдсонгүй." };

    const placements = await db
      .select({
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
        placements: placements.map((p) => ({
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
      .select({ id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status })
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

    revalidatePath("/wordsearch/manage");
    revalidatePath(`/wordsearch/manage/${id}`);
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
