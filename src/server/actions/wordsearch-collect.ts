"use server";

// RM-10 (Q-59): collecting words from participants before the grid exists.
// Flow: createPuzzle(wordSource "collect") → status "collecting" → participants submitCollectedWords
// (3–5 each) → the admin approves/rejects each distinct word → closeCollection saves the approved
// words to the word bank, generates the grid and moves the puzzle to "draft" (then the usual
// publish → registration → play). Authors are returned to the admin only (getCollectionReview).

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq, and, inArray, notInArray, asc } from "drizzle-orm";
import { db } from "@/db";
import {
  wordsearchPuzzles, wordsearchPlacements, wordsearchWords, wordsearchSubmissions,
  normalizeWordSearchLanguage, normalizeWordSearchAudienceType, type WordSearchLanguage,
} from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { requireSession, requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { isWordSearchAudienceMember } from "@/lib/wordsearch/audience";
import { canonicalizeCategory } from "@/lib/wordsearch/normalize";
import { generateWordSearch, type GenerateWord } from "@/lib/wordsearch/generate";
import {
  validateCollectedWords, groupSubmissions, suggestGridSize, COLLECTED_WORDS_CATEGORY,
  COLLECT_MIN_TOTAL_WORDS, GRID_MIN, GRID_MAX, type SubmissionGroup,
} from "@/lib/wordsearch/collect";
import { isValidUuid } from "@/lib/wordsearch/util";
import { m } from "@/lib/validators/messages";
import { zodFieldErrors, type ActionResult } from "./types";

const NOT_FOUND = "Үг олдог олдсонгүй.";
const NOT_COLLECTING = "Үг цуглуулах хугацаа дууссан байна.";

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function revalidateCollection(puzzleId: string) {
  revalidatePath("/quiz");
  revalidatePath("/wordsearch/manage");
  revalidatePath(`/wordsearch/manage/${puzzleId}`);
}

// ── participant: my words ──────────────────────────────────────────

export type MyCollection = {
  puzzleId: string;
  title: string;
  language: WordSearchLanguage;
  collectionClosesAt: Date | null;
  /** false once the admin generated the grid or the deadline passed. */
  open: boolean;
  words: { word: string; status: "pending" | "approved" | "rejected" }[];
};

export async function getMyCollection(puzzleId: string): Promise<ActionResult<MyCollection>> {
  try {
    if (!isValidUuid(puzzleId)) return { ok: false, error: NOT_FOUND };
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    const [puzzle] = await db
      .select({
        id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status,
        language: wordsearchPuzzles.language, audienceType: wordsearchPuzzles.audienceType,
        collectionClosesAt: wordsearchPuzzles.collectionClosesAt,
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: NOT_FOUND };
    const member = await isWordSearchAudienceMember(
      orgId, puzzleId, session.user.id, normalizeWordSearchAudienceType(puzzle.audienceType),
    );
    if (!member) return { ok: false, error: "Танд оногдоогүй." };

    const rows = await db
      .select({ word: wordsearchSubmissions.word, status: wordsearchSubmissions.status })
      .from(wordsearchSubmissions)
      .where(and(
        eq(wordsearchSubmissions.puzzleId, puzzleId),
        eq(wordsearchSubmissions.organizationId, orgId),
        eq(wordsearchSubmissions.userId, session.user.id),
      ))
      .orderBy(asc(wordsearchSubmissions.createdAt));

    const open = puzzle.status === "collecting"
      && (!puzzle.collectionClosesAt || puzzle.collectionClosesAt > new Date());
    return {
      ok: true,
      data: {
        puzzleId,
        title: puzzle.title,
        language: normalizeWordSearchLanguage(puzzle.language),
        collectionClosesAt: puzzle.collectionClosesAt,
        open,
        words: rows.map((r) => ({ word: r.word, status: r.status as MyCollection["words"][number]["status"] })),
      },
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үгсийг татахад алдаа гарлаа." };
  }
}

// ── participant: submit / edit my 3–5 words ────────────────────────

const submitSchema = z.object({
  puzzleId: z.string().uuid(m.uuid),
  words: z.array(z.string().max(255, m.max(255))).max(20, m.max(20)),
});

export async function submitCollectedWords(
  puzzleId: string,
  words: string[],
): Promise<ActionResult<{ count: number }>> {
  try {
    const parsed = submitSchema.safeParse({ puzzleId, words });
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const userId = session.user.id;

    const result = await db.transaction(async (tx) => {
      // Lock the puzzle so a submission cannot land after closeCollection read the words.
      const [puzzle] = await tx
        .select({
          status: wordsearchPuzzles.status, language: wordsearchPuzzles.language,
          audienceType: wordsearchPuzzles.audienceType, collectionClosesAt: wordsearchPuzzles.collectionClosesAt,
        })
        .from(wordsearchPuzzles)
        .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
        .for("update");
      if (!puzzle) return { ok: false as const, error: NOT_FOUND };
      if (puzzle.status !== "collecting") return { ok: false as const, error: NOT_COLLECTING };
      if (puzzle.collectionClosesAt && puzzle.collectionClosesAt <= new Date()) {
        return { ok: false as const, error: NOT_COLLECTING };
      }
      const member = await isWordSearchAudienceMember(
        orgId, puzzleId, userId, normalizeWordSearchAudienceType(puzzle.audienceType),
      );
      if (!member) return { ok: false as const, error: "Танд оногдоогүй." };

      const checked = validateCollectedWords(parsed.data.words, normalizeWordSearchLanguage(puzzle.language));
      if (!checked.ok) {
        return { ok: false as const, error: checked.error };
      }
      const wanted = new Map(checked.words.map((w) => [w.normalized, w.raw]));

      const mine = await tx
        .select({ id: wordsearchSubmissions.id, wordNormalized: wordsearchSubmissions.wordNormalized, word: wordsearchSubmissions.word, status: wordsearchSubmissions.status })
        .from(wordsearchSubmissions)
        .where(and(
          eq(wordsearchSubmissions.puzzleId, puzzleId),
          eq(wordsearchSubmissions.organizationId, orgId),
          eq(wordsearchSubmissions.userId, userId),
        ));
      // A word the admin already decided stays: the participant may not withdraw it.
      const decided = mine.filter((r) => r.status !== "pending" && !wanted.has(r.wordNormalized));
      if (decided.length > 0) {
        return {
          ok: false as const,
          error: `Шийдвэрлэгдсэн үгийг хасах боломжгүй: ${decided.map((r) => r.word).join(", ")}.`,
        };
      }

      const removed = mine.filter((r) => r.status === "pending" && !wanted.has(r.wordNormalized)).map((r) => r.id);
      if (removed.length > 0) {
        await tx.delete(wordsearchSubmissions).where(inArray(wordsearchSubmissions.id, removed));
      }

      const have = new Set(mine.map((r) => r.wordNormalized));
      const fresh = [...wanted].filter(([n]) => !have.has(n));
      if (fresh.length > 0) {
        // Always pending — never copy another person's decision onto a new row: that would tell
        // the participant which words are already approved (i.e. in the grid) before play starts.
        // The admin view shows a word with mixed rows as pending, so it gets decided again.
        await tx.insert(wordsearchSubmissions).values(
          fresh.map(([normalized, raw]) => ({
            organizationId: orgId, puzzleId, userId, word: raw, wordNormalized: normalized,
          })),
        ).onConflictDoNothing();
      }
      return { ok: true as const, data: { count: wanted.size } };
    });

    if (result.ok) revalidateCollection(puzzleId);
    return result;
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үг илгээхэд алдаа гарлаа." };
  }
}

// ── admin: review ──────────────────────────────────────────────────

export type CollectionReview = {
  puzzleId: string;
  title: string;
  language: WordSearchLanguage;
  open: boolean;
  collectionClosesAt: Date | null;
  submitterCount: number;
  groups: SubmissionGroup[];
  approvedCount: number;
  /** Grid suggested for the approved words (the admin may change it). */
  suggestedGrid: { rows: number; cols: number };
};

export async function getCollectionReview(puzzleId: string): Promise<ActionResult<CollectionReview>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(puzzleId)) return { ok: false, error: NOT_FOUND };

    const [puzzle] = await db
      .select({
        title: wordsearchPuzzles.title, status: wordsearchPuzzles.status, language: wordsearchPuzzles.language,
        collectionClosesAt: wordsearchPuzzles.collectionClosesAt,
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: NOT_FOUND };

    const rows = await db
      .select({
        userId: wordsearchSubmissions.userId, word: wordsearchSubmissions.word,
        wordNormalized: wordsearchSubmissions.wordNormalized, status: wordsearchSubmissions.status,
        lastName: users.lastName, firstName: users.firstName,
      })
      .from(wordsearchSubmissions)
      .innerJoin(users, eq(wordsearchSubmissions.userId, users.id))
      .where(and(eq(wordsearchSubmissions.puzzleId, puzzleId), eq(wordsearchSubmissions.organizationId, orgId)))
      .orderBy(asc(wordsearchSubmissions.createdAt));

    const groups = groupSubmissions(rows.map((r) => ({
      wordNormalized: r.wordNormalized, word: r.word, status: r.status,
      userName: `${r.lastName.charAt(0)}.${r.firstName}`,
    })));
    const approved = groups.filter((g) => g.status === "approved").map((g) => g.wordNormalized);
    return {
      ok: true,
      data: {
        puzzleId,
        title: puzzle.title,
        language: normalizeWordSearchLanguage(puzzle.language),
        open: puzzle.status === "collecting",
        collectionClosesAt: puzzle.collectionClosesAt,
        submitterCount: new Set(rows.map((r) => r.userId)).size,
        groups,
        approvedCount: approved.length,
        suggestedGrid: suggestGridSize(approved),
      },
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Илгээсэн үгсийг татахад алдаа гарлаа." };
  }
}

const reviewSchema = z.object({
  puzzleId: z.string().uuid(m.uuid),
  wordNormalized: z.string().min(1, m.required).max(255, m.max(255)),
  decision: z.enum(["pending", "approved", "rejected"], { message: m.enum }),
});

/** Approve / reject / reset one distinct word — applies to every participant who sent it. */
export async function reviewCollectedWord(
  puzzleId: string,
  wordNormalized: string,
  decision: "pending" | "approved" | "rejected",
): Promise<ActionResult> {
  try {
    const parsed = reviewSchema.safeParse({ puzzleId, wordNormalized, decision });
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    const res = await db.transaction(async (tx) => {
      const [puzzle] = await tx
        .select({ status: wordsearchPuzzles.status })
        .from(wordsearchPuzzles)
        .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
        .for("update");
      if (!puzzle) return { ok: false as const, error: NOT_FOUND };
      if (puzzle.status !== "collecting") return { ok: false as const, error: "Тор аль хэдийн үүссэн байна." };
      const updated = await tx.update(wordsearchSubmissions)
        .set({
          status: decision,
          reviewedBy: decision === "pending" ? null : session.user.id,
          reviewedAt: decision === "pending" ? null : new Date(),
        })
        .where(and(
          eq(wordsearchSubmissions.puzzleId, puzzleId),
          eq(wordsearchSubmissions.organizationId, orgId),
          eq(wordsearchSubmissions.wordNormalized, wordNormalized),
        ))
        .returning({ id: wordsearchSubmissions.id });
      if (updated.length === 0) return { ok: false as const, error: "Үг олдсонгүй." };
      return { ok: true as const, data: undefined };
    });

    if (res.ok) revalidateCollection(puzzleId);
    return res;
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Шийдвэр хадгалахад алдаа гарлаа." };
  }
}

// ── admin: close the collection and generate the grid ──────────────

const closeSchema = z.object({
  puzzleId: z.string().uuid(m.uuid),
  gridRows: z.coerce.number().int(m.integer).min(GRID_MIN, m.minNumber(GRID_MIN)).max(GRID_MAX, m.maxNumber(GRID_MAX)),
  gridCols: z.coerce.number().int(m.integer).min(GRID_MIN, m.minNumber(GRID_MIN)).max(GRID_MAX, m.maxNumber(GRID_MAX)),
  extraCount: z.coerce.number().int(m.integer).min(0, m.minNumber(0)).max(100, m.maxNumber(100)).default(0),
  categories: z.array(z.string().max(100, m.max(100))).max(200, m.max(200)).default([]),
});

// z.input (not z.output): this is the caller's argument — extraCount/categories have defaults.
export type CloseCollectionInput = z.input<typeof closeSchema>;

export async function closeCollection(
  input: CloseCollectionInput,
): Promise<ActionResult<{ placedCount: number; totalWords: number }>> {
  try {
    const parsed = closeSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: "Оролт буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    const { puzzleId, gridRows, gridCols, extraCount } = parsed.data;
    const categories = [...new Set(parsed.data.categories.map(canonicalizeCategory).filter(Boolean))];

    const res = await db.transaction(async (tx) => {
      const [puzzle] = await tx
        .select({ title: wordsearchPuzzles.title, status: wordsearchPuzzles.status, language: wordsearchPuzzles.language })
        .from(wordsearchPuzzles)
        .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
        .for("update");
      if (!puzzle) return { ok: false as const, error: NOT_FOUND };
      if (puzzle.status !== "collecting") return { ok: false as const, error: "Тор аль хэдийн үүссэн байна." };
      const language = normalizeWordSearchLanguage(puzzle.language);

      // Approved distinct words (first spelling sent wins as the display form).
      const approvedRows = await tx
        .select({ word: wordsearchSubmissions.word, wordNormalized: wordsearchSubmissions.wordNormalized })
        .from(wordsearchSubmissions)
        .where(and(
          eq(wordsearchSubmissions.puzzleId, puzzleId),
          eq(wordsearchSubmissions.organizationId, orgId),
          eq(wordsearchSubmissions.status, "approved"),
        ))
        .orderBy(asc(wordsearchSubmissions.createdAt));
      const approved = new Map<string, string>();
      for (const r of approvedRows) if (!approved.has(r.wordNormalized)) approved.set(r.wordNormalized, r.word);

      if (approved.size + extraCount < COLLECT_MIN_TOTAL_WORDS) {
        return {
          ok: false as const,
          error: `Тор үүсгэхэд дор хаяж ${COLLECT_MIN_TOTAL_WORDS} үг хэрэгтэй (зөвшөөрсөн ${approved.size}).`,
        };
      }

      // Save the approved words to the word bank (reusable later), then read their ids back —
      // a word already in that category keeps its existing row.
      const words: GenerateWord[] = [];
      if (approved.size > 0) {
        await tx.insert(wordsearchWords).values(
          [...approved].map(([normalized, raw]) => ({
            organizationId: orgId, category: COLLECTED_WORDS_CATEGORY, language,
            word: raw, wordNormalized: normalized, createdBy: session.user.id,
          })),
        ).onConflictDoNothing();
        const bankRows = await tx
          .select({ id: wordsearchWords.id, wordNormalized: wordsearchWords.wordNormalized })
          .from(wordsearchWords)
          .where(and(
            eq(wordsearchWords.organizationId, orgId),
            eq(wordsearchWords.category, COLLECTED_WORDS_CATEGORY),
            eq(wordsearchWords.language, language),
            inArray(wordsearchWords.wordNormalized, [...approved.keys()]),
          ));
        for (const r of bankRows) words.push({ wordId: r.id, word: r.wordNormalized });
      }

      if (extraCount > 0) {
        const conditions = [
          eq(wordsearchWords.organizationId, orgId),
          eq(wordsearchWords.language, language),
          eq(wordsearchWords.isActive, true),
        ];
        if (categories.length > 0) conditions.push(inArray(wordsearchWords.category, categories));
        if (approved.size > 0) conditions.push(notInArray(wordsearchWords.wordNormalized, [...approved.keys()]));
        const pool = await tx
          .select({ id: wordsearchWords.id, word: wordsearchWords.wordNormalized })
          .from(wordsearchWords)
          .where(and(...conditions));
        const seen = new Set<string>();
        const distinct = pool.filter((w) => (seen.has(w.word) ? false : (seen.add(w.word), true)));
        if (distinct.length < extraCount) {
          return {
            ok: false as const,
            error: `Үгийн санд хүрэлцэх үг алга: ${distinct.length} олдлоо, ${extraCount} хэрэгтэй.`,
            fieldErrors: { extraCount: `Одоогоор ${distinct.length} үг байна.` },
          };
        }
        for (const w of shuffle(distinct).slice(0, extraCount)) words.push({ wordId: w.id, word: w.word });
      }

      const seed = Date.now() ^ Math.floor(Math.random() * 0xffffffff);
      const generated = generateWordSearch(words, gridRows, gridCols, language, seed);
      const wordById = new Map(words.map((w) => [w.wordId, w.word]));
      const placementRows = [
        ...generated.placements.map((p) => ({
          organizationId: orgId, puzzleId, wordId: p.wordId, placed: true,
          startRow: p.startRow, startCol: p.startCol, dr: p.dr, dc: p.dc, word: p.word, skipReason: null,
        })),
        ...generated.skipped.map((s) => ({
          organizationId: orgId, puzzleId, wordId: s.wordId, placed: false,
          startRow: null, startCol: null, dr: null, dc: null, word: wordById.get(s.wordId) ?? "", skipReason: s.reason,
        })),
      ];
      if (placementRows.length > 0) await tx.insert(wordsearchPlacements).values(placementRows);
      await tx.update(wordsearchPuzzles)
        .set({ status: "draft", gridRows, gridCols, gridLetters: generated.grid, updatedAt: new Date() })
        .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)));

      return {
        ok: true as const,
        data: { placedCount: generated.placedCount, totalWords: words.length },
        title: puzzle.title,
        approvedCount: approved.size,
      };
    });

    if (!res.ok) return res;
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "wordsearch_puzzle.collection_closed",
      targetType: "wordsearch_puzzle",
      targetId: puzzleId,
      targetLabel: res.title,
      summary: `"${res.title}" үг цуглуулалт хаагдаж тор үүслээ: оролцогчдын ${res.approvedCount} үг`
        + `${extraCount > 0 ? ` + үгийн сангаас ${extraCount}` : ""}, ${res.data.placedCount}/${res.data.totalWords} багтлаа.`,
    });
    revalidateCollection(puzzleId);
    return { ok: true, data: res.data };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Тор үүсгэхэд алдаа гарлаа." };
  }
}
