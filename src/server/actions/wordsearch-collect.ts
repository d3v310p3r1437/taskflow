"use server";

// RM-10 (Q-59): collecting words from participants before the grid exists.
// Flow: createPuzzle(wordSource "collect") → status "collecting" → participants submitCollectedWords
// (the puzzle's min–max each; submitting joins the puzzle — RM-10b) → the admin approves/rejects
// each distinct word (one at a time or in bulk) → closeCollection saves the approved
// words to the word bank, generates the grid and moves the puzzle to "draft" (then the usual
// publish → registration → play). Authors are returned to the admin only (getCollectionReview).

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { eq, and, inArray, notInArray, asc, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  wordsearchPuzzles, wordsearchPlacements, wordsearchWords, wordsearchSubmissions, wordsearchParticipants,
  normalizeWordSearchLanguage, normalizeWordSearchAudienceType, type WordSearchLanguage,
} from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { requireSession, requirePermission, getSessionOrgId, AuthError } from "@/lib/rbac";
import { writeAuditLog } from "@/lib/audit";
import { isWordSearchAudienceMember, getWordSearchAudienceUserIds } from "@/lib/wordsearch/audience";
import { collectRemindersByUser, claimCollectReminder } from "@/lib/wordsearch/remind";
import { notifyMany } from "@/lib/notify";
import { wordsearchEmitter } from "@/lib/wordsearch/emitter";
import { canonicalizeCategory } from "@/lib/wordsearch/normalize";
import { generateWordSearch, type GenerateWord } from "@/lib/wordsearch/generate";
import {
  validateCollectedWords, groupSubmissions, suggestGridSize, COLLECTED_WORDS_CATEGORY,
  COLLECT_MIN_TOTAL_WORDS, GRID_MIN, GRID_MAX, type SubmissionGroup,
  rosterStatus, COLLECT_REMIND_COOLDOWN_MIN, collectWordsLabel, compareRoster, remindEligible, remindCoolingDown, type RosterStatus,
} from "@/lib/wordsearch/collect";
import { isValidUuid } from "@/lib/wordsearch/util";
import { m } from "@/lib/validators/messages";
import { zodFieldErrors, type ActionResult } from "./types";
import { requireModule } from "@/lib/modules/state";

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

// RM-10b realtime: a bare "something changed" signal — no words, no authors. Each client re-reads
// only what it is allowed to see (the admin the review, a participant their own words).
function signalCollection(puzzleId: string, type: "collection_updated" | "status_changed") {
  wordsearchEmitter.emitToPuzzle(puzzleId, { type });
}

/** Who may send words: the puzzle's audience, plus anyone already joined (e.g. the creator who
 *  chose to take part). Runs on the caller's executor so it sees the same transaction. */
async function canSubmitWords(
  exec: Pick<typeof db, "select">,
  orgId: string,
  puzzleId: string,
  userId: string,
  audienceType: string,
): Promise<boolean> {
  const [joined] = await exec
    .select({ id: wordsearchParticipants.id })
    .from(wordsearchParticipants)
    .where(and(
      eq(wordsearchParticipants.puzzleId, puzzleId),
      eq(wordsearchParticipants.userId, userId),
      eq(wordsearchParticipants.organizationId, orgId),
    ))
    .limit(1);
  if (joined) return true;
  return isWordSearchAudienceMember(orgId, puzzleId, userId, normalizeWordSearchAudienceType(audienceType));
}

// ── participant: my words ──────────────────────────────────────────

export type MyCollection = {
  puzzleId: string;
  title: string;
  language: WordSearchLanguage;
  collectionClosesAt: Date | null;
  /** The puzzle's word limits per participant (RM-10b). */
  minWords: number;
  maxWords: number;
  /** false once the admin generated the grid or the deadline passed. */
  open: boolean;
  words: { word: string; status: "pending" | "approved" | "rejected" }[];
};

export async function getMyCollection(puzzleId: string): Promise<ActionResult<MyCollection>> {
  try {
    if (!isValidUuid(puzzleId)) return { ok: false, error: NOT_FOUND };
    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId = await getSessionOrgId();

    const [puzzle] = await db
      .select({
        id: wordsearchPuzzles.id, title: wordsearchPuzzles.title, status: wordsearchPuzzles.status,
        language: wordsearchPuzzles.language, audienceType: wordsearchPuzzles.audienceType,
        collectionClosesAt: wordsearchPuzzles.collectionClosesAt,
        minWords: wordsearchPuzzles.collectMinWords, maxWords: wordsearchPuzzles.collectMaxWords,
      })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: NOT_FOUND };
    const member = await canSubmitWords(db, orgId, puzzleId, session.user.id, puzzle.audienceType);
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
        minWords: puzzle.minWords,
        maxWords: puzzle.maxWords,
        open,
        words: rows.map((r) => ({ word: r.word, status: r.status as MyCollection["words"][number]["status"] })),
      },
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Үгсийг татахад алдаа гарлаа." };
  }
}

// ── participant: submit / edit my words (the puzzle's min–max) ────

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
    await requireModule("wordsearch");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    const userId = session.user.id;

    const result = await db.transaction(async (tx) => {
      // Lock the puzzle so a submission cannot land after closeCollection read the words.
      const [puzzle] = await tx
        .select({
          status: wordsearchPuzzles.status, language: wordsearchPuzzles.language,
          audienceType: wordsearchPuzzles.audienceType, collectionClosesAt: wordsearchPuzzles.collectionClosesAt,
          minWords: wordsearchPuzzles.collectMinWords, maxWords: wordsearchPuzzles.collectMaxWords,
        })
        .from(wordsearchPuzzles)
        .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
        .for("update");
      if (!puzzle) return { ok: false as const, error: NOT_FOUND };
      if (puzzle.status !== "collecting") return { ok: false as const, error: NOT_COLLECTING };
      if (puzzle.collectionClosesAt && puzzle.collectionClosesAt <= new Date()) {
        return { ok: false as const, error: NOT_COLLECTING };
      }
      const member = await canSubmitWords(tx, orgId, puzzleId, userId, puzzle.audienceType);
      if (!member) return { ok: false as const, error: "Танд оногдоогүй." };

      const checked = validateCollectedWords(
        parsed.data.words, normalizeWordSearchLanguage(puzzle.language),
        { min: puzzle.minWords, max: puzzle.maxWords },
      );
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
      // RM-10b: sending words is taking part — join now so nobody has to press «Нэгдэх» again
      // once the puzzle is published.
      await tx.insert(wordsearchParticipants)
        .values({ puzzleId, organizationId: orgId, userId })
        .onConflictDoNothing({ target: [wordsearchParticipants.puzzleId, wordsearchParticipants.userId] });
      return { ok: true as const, data: { count: wanted.size } };
    });

    if (result.ok) {
      revalidateCollection(puzzleId);
      signalCollection(puzzleId, "collection_updated");
    }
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
  /** The puzzle's word limits per participant (RM-10b). */
  minWords: number;
  maxWords: number;
  /** The viewing admin may send words too (audience member or joined, e.g. the creator). */
  canSubmit: boolean;
  groups: SubmissionGroup[];
  approvedCount: number;
  /** Grid suggested for the approved words (the admin may change it). */
  suggestedGrid: { rows: number; cols: number };
  /** Everyone who may send words (audience ∪ joined) with how many they sent. */
  roster: RosterEntry[];
  /** The viewing admin (no reminder to themself). */
  viewerId: string;
};

/** lastRemindedAt: when this person was last reminded; coolingDown: reminded within COLLECT_REMIND_COOLDOWN_MIN (as of load). */
export type RosterEntry = {
  userId: string; name: string; submitted: number; status: RosterStatus; isActive: boolean;
  lastRemindedAt: Date | null; coolingDown: boolean;
};

/** Audience (dynamic "all" or the targets snapshot) plus anyone who joined, e.g. the creator. */
async function collectRoster(
  orgId: string, puzzleId: string, audienceType: string, minWords: number, counts: Map<string, number>, puzzleCreatedAt: Date,
): Promise<RosterEntry[]> {
  const [audience, joined, reminded] = await Promise.all([
    getWordSearchAudienceUserIds(orgId, puzzleId, normalizeWordSearchAudienceType(audienceType)),
    db.select({ userId: wordsearchParticipants.userId }).from(wordsearchParticipants)
      .where(and(eq(wordsearchParticipants.puzzleId, puzzleId), eq(wordsearchParticipants.organizationId, orgId))),
    collectRemindersByUser(orgId, puzzleId, puzzleCreatedAt),
  ]);
  const now = Date.now();
  const ids = [...new Set([...audience, ...joined.map((j) => j.userId), ...counts.keys()])];
  if (ids.length === 0) return [];
  const people = await db.select({ id: users.id, lastName: users.lastName, firstName: users.firstName, isActive: users.isActive })
    .from(users).where(and(inArray(users.id, ids), eq(users.organizationId, orgId)));
  return people
    .filter((p) => p.isActive || (counts.get(p.id) ?? 0) > 0)
    .map((p) => {
      const submitted = counts.get(p.id) ?? 0;
      return {
        userId: p.id, name: `${p.lastName} ${p.firstName}`.trim(), submitted, status: rosterStatus(submitted, minWords),
        isActive: p.isActive, lastRemindedAt: reminded.get(p.id) ?? null,
        coolingDown: remindCoolingDown(reminded.get(p.id), now),
      };
    })
    .sort(compareRoster);
}


export async function getCollectionReview(puzzleId: string): Promise<ActionResult<CollectionReview>> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    if (!isValidUuid(puzzleId)) return { ok: false, error: NOT_FOUND };

    const [puzzle] = await db
      .select({
        title: wordsearchPuzzles.title, status: wordsearchPuzzles.status, language: wordsearchPuzzles.language,
        collectionClosesAt: wordsearchPuzzles.collectionClosesAt, audienceType: wordsearchPuzzles.audienceType,
        createdAt: wordsearchPuzzles.createdAt,
        minWords: wordsearchPuzzles.collectMinWords, maxWords: wordsearchPuzzles.collectMaxWords,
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
    const canSubmit = await canSubmitWords(db, orgId, puzzleId, session.user.id, puzzle.audienceType);
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.userId, (counts.get(r.userId) ?? 0) + 1);
    const roster = await collectRoster(orgId, puzzleId, puzzle.audienceType, puzzle.minWords, counts, puzzle.createdAt);
    return {
      ok: true,
      data: {
        puzzleId,
        title: puzzle.title,
        language: normalizeWordSearchLanguage(puzzle.language),
        open: puzzle.status === "collecting",
        collectionClosesAt: puzzle.collectionClosesAt,
        submitterCount: new Set(rows.map((r) => r.userId)).size,
        minWords: puzzle.minWords,
        maxWords: puzzle.maxWords,
        canSubmit,
        groups,
        approvedCount: approved.length,
        suggestedGrid: suggestGridSize(approved),
        roster,
        viewerId: session.user.id,
      },
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Илгээсэн үгсийг татахад алдаа гарлаа." };
  }
}

const reviewSchema = z.object({
  puzzleId: z.string().uuid(m.uuid),
  wordsNormalized: z.array(z.string().min(1, m.required).max(255, m.max(255))).min(1, m.required).max(5000, m.max(5000)),
  decision: z.enum(["pending", "approved", "rejected"], { message: m.enum }),
});

/** Approve / reject / reset distinct words — one or many at once (RM-10b «Бүгдийг зөвшөөрөх»).
 *  Each applies to every participant who sent that word. */
export async function reviewCollectedWords(
  puzzleId: string,
  wordsNormalized: string[],
  decision: "pending" | "approved" | "rejected",
): Promise<ActionResult<{ count: number }>> {
  try {
    const parsed = reviewSchema.safeParse({ puzzleId, wordsNormalized, decision });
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
          inArray(wordsearchSubmissions.wordNormalized, [...new Set(parsed.data.wordsNormalized)]),
        ))
        .returning({ wordNormalized: wordsearchSubmissions.wordNormalized });
      if (updated.length === 0) return { ok: false as const, error: "Үг олдсонгүй." };
      return { ok: true as const, data: { count: new Set(updated.map((u) => u.wordNormalized)).size } };
    });

    if (res.ok) {
      revalidateCollection(puzzleId);
      signalCollection(puzzleId, "collection_updated");
    }
    return res;
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Шийдвэр хадгалахад алдаа гарлаа." };
  }
}

/** «Бүгдийг зөвшөөрөх»: approve every word that is still undecided — decided on the server at
 *  this moment, not from the admin's possibly stale page, so a word another admin rejected in the
 *  meantime stays rejected. A word counts as undecided when any of its rows is pending or its rows
 *  disagree (the review shows such a word as pending); all of its rows become approved. */
export async function approveAllPendingWords(puzzleId: string): Promise<ActionResult<{ count: number }>> {
  try {
    if (!isValidUuid(puzzleId)) return { ok: false, error: NOT_FOUND };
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
      const undecided = (await tx
        .select({ wordNormalized: wordsearchSubmissions.wordNormalized })
        .from(wordsearchSubmissions)
        .where(and(eq(wordsearchSubmissions.puzzleId, puzzleId), eq(wordsearchSubmissions.organizationId, orgId)))
        .groupBy(wordsearchSubmissions.wordNormalized)
        .having(sql`bool_or(${wordsearchSubmissions.status} = 'pending') OR count(DISTINCT ${wordsearchSubmissions.status}) > 1`)
      ).map((r) => r.wordNormalized);
      if (undecided.length === 0) return { ok: true as const, data: { count: 0 } };
      await tx.update(wordsearchSubmissions)
        .set({ status: "approved", reviewedBy: session.user.id, reviewedAt: new Date() })
        .where(and(
          eq(wordsearchSubmissions.puzzleId, puzzleId),
          eq(wordsearchSubmissions.organizationId, orgId),
          inArray(wordsearchSubmissions.wordNormalized, undecided),
        ));
      return { ok: true as const, data: { count: undecided.length } };
    });

    if (res.ok && res.data.count > 0) {
      revalidateCollection(puzzleId);
      signalCollection(puzzleId, "collection_updated");
    }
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
    signalCollection(puzzleId, "status_changed");
    return { ok: true, data: res.data };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Тор үүсгэхэд алдаа гарлаа." };
  }
}

// ── admin: remind those who have not sent (enough) words ─────────────

const remindSchema = z.object({
  puzzleId: z.string().refine(isValidUuid, { message: NOT_FOUND }),
  /** One person; omitted = everyone who may be reminded now. */
  userId: z.string().refine(isValidUuid, { message: m.uuid }).optional(),
});

/**
 * Notifies active people with no / too few words. Each person at most once per
 * COLLECT_REMIND_COOLDOWN_MIN (single or bulk); bulk skips those reminded recently.
 */
export async function remindCollection(input: z.input<typeof remindSchema>): Promise<ActionResult<{ count: number }>> {
  try {
    const session = await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    const parsed = remindSchema.safeParse(input);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? NOT_FOUND };
    const { puzzleId, userId } = parsed.data;
    const [puzzle] = await db
      .select({ title: wordsearchPuzzles.title, status: wordsearchPuzzles.status, audienceType: wordsearchPuzzles.audienceType,
        createdAt: wordsearchPuzzles.createdAt, minWords: wordsearchPuzzles.collectMinWords, maxWords: wordsearchPuzzles.collectMaxWords })
      .from(wordsearchPuzzles)
      .where(and(eq(wordsearchPuzzles.id, puzzleId), eq(wordsearchPuzzles.organizationId, orgId)))
      .limit(1);
    if (!puzzle) return { ok: false, error: NOT_FOUND };
    if (puzzle.status !== "collecting") return { ok: false, error: NOT_COLLECTING };

    const rows = await db.select({ userId: wordsearchSubmissions.userId }).from(wordsearchSubmissions)
      .where(and(eq(wordsearchSubmissions.puzzleId, puzzleId), eq(wordsearchSubmissions.organizationId, orgId)));
    const counts = new Map<string, number>();
    for (const r of rows) counts.set(r.userId, (counts.get(r.userId) ?? 0) + 1);
    const roster = await collectRoster(orgId, puzzleId, puzzle.audienceType, puzzle.minWords, counts, puzzle.createdAt);
    const pool = userId ? roster.filter((r) => r.userId === userId) : roster;
    if (userId) {
      const one = pool[0];
      if (!one) return { ok: false, error: "Энэ хүн тухайн үг олдогт хамрагдаагүй байна." };
      if (!one.isActive || one.status === "done" || one.userId === session.user.id) {
        return { ok: false, error: "Энэ хүнд сануулах шаардлагагүй." };
      }
    }

    // Per-person cooldown check + audit row (= the marker) under one lock/transaction, before notifying.
    const targets = await claimCollectReminder({
      orgId, puzzleId, actorUserId: session.user.id, actorName: session.user.name ?? null, title: puzzle.title,
      stillAllowed: (last) => remindEligible(pool, last, session.user.id, Date.now()),
    });
    if (targets === null) return { ok: false, error: NOT_COLLECTING };
    if (targets.length === 0) {
      return { ok: false, error: userId
        ? `Энэ хүнд ${COLLECT_REMIND_COOLDOWN_MIN} минутад нэг л удаа сануулна.`
        : `Сануулах хүн алга — бүгд үгээ илгээсэн эсвэл сүүлийн ${COLLECT_REMIND_COOLDOWN_MIN} минутад сануулга авсан.` };
    }
    void notifyMany({
      organizationId: orgId, userIds: targets, actorId: session.user.id, type: "wordsearch",
      title: "Үг олдогт үгээ илгээнэ үү",
      body: (who) => `${who} сануулж байна: "${puzzle.title}" үг олдогт ${collectWordsLabel(puzzle.minWords, puzzle.maxWords)} үг илгээнэ үү.`,
      link: "/quiz",
    });
    revalidateCollection(puzzleId);
    signalCollection(puzzleId, "collection_updated"); // other admins see who was reminded
    return { ok: true, data: { count: targets.length } };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    return { ok: false, error: "Сануулга илгээхэд алдаа гарлаа." };
  }
}
