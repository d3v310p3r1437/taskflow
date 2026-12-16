"use server";

import { db } from "@/db";
import { wordsearchPuzzles, wordsearchAttempts } from "@/db/schema/wordsearch";
import { users } from "@/db/schema/users";
import { requirePermission, getSessionOrgId, getMyPermissions, AuthError } from "@/lib/rbac";
import { getWordSearchLeaderboardRows, type WordSearchLeaderboardRow } from "@/lib/wordsearch/leaderboard";
import { isValidUuid } from "@/lib/wordsearch/util";
import { type ActionResult } from "./types";
import { eq, and, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { requireModule } from "@/lib/modules/state";

export type WordSearchReportMetrics = {
  totalPuzzles:   number;
  totalAttempts:  number;
  avgScorePct:    number | null;
  avgTimeSeconds: number | null;
};

export type WordSearchByItemRow = {
  puzzleId:        string;
  title:           string;
  takerCount:      number;
  avgScorePct:     number | null;
  avgTimeSeconds:  number | null;
  totalWords:      number;
  avgFoundWords:   number | null;
};

export type WordSearchByEmployeeRow = {
  userId:       string;
  lastName:     string;
  firstName:    string;
  attemptCount: number;
  avgScorePct:  number | null;
  /** false бол ойролцоо тоо: 2-с цөөн оролдлого — дундаж оноог "хангалттай өгөгдөлгүй" гэж харуулна. */
  sufficient:   boolean;
};

export type WordSearchReportData = {
  metrics:  WordSearchReportMetrics;
  byPuzzle: WordSearchByItemRow[];
  byEmployee: WordSearchByEmployeeRow[];
};

function roundOne(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "string" ? parseFloat(v) : v;
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

const AVG_SCORE_EXPR = sql<number | null>`ROUND(AVG(${wordsearchAttempts.foundWordsCount}::numeric / NULLIF(${wordsearchAttempts.totalWordsCount}, 0) * 100), 1)`;
// auto_finished (admin "Хаах" дарахад одоо байгаа found_words_count-оор албадан дуусгасан)
// attempt-ийн хугацаа = хаасан цаг - эхэлсэн цаг (бодит тоглосон хугацаа биш, ихэвчлэн хэт
// урт) тул дундаж хугацааны тооцооноос хасна — гэхдээ AVG_SCORE-д хамруулна (оноо бодит утга).
const AVG_TIME_EXPR = sql<number | null>`ROUND(AVG(EXTRACT(EPOCH FROM (${wordsearchAttempts.submittedAt} - ${wordsearchAttempts.startedAt}))) FILTER (WHERE NOT ${wordsearchAttempts.autoFinished}), 0)`;

// ── getWordSearchTabAvailability ───────────────────────────────────
// /quiz/report-ийн "Үг олдог" таб харагдах эсэхийг шалгана. wordsearch:manage эрхгүй бол
// (мөн алдаа гарвал) false буцаана — таб зүгээр нуугдана, алдаа харуулахгүй.

export async function getWordSearchTabAvailability(): Promise<boolean> {
  try {
    const perms = await getMyPermissions();
    if (!perms.includes("*") && !perms.includes("wordsearch:manage")) return false;

    await requireModule("wordsearch");
    const orgId = await getSessionOrgId();
    const row = await db
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(wordsearchAttempts)
      .where(and(eq(wordsearchAttempts.organizationId, orgId), eq(wordsearchAttempts.status, "submitted")))
      .then((r) => r[0]);

    return (row?.cnt ?? 0) > 0;
  } catch {
    return false;
  }
}

// ── getWordSearchReport ───────────────────────────────────────────
// Зөвхөн wordsearch:manage эрхтэй (org-admin/супер-админ) үзнэ — org-ийн бүх өгөгдөл.
// found_words-тэй JOIN шаардлагагүй (crossword-оос хялбар) — foundWordsCount/totalWordsCount
// аль хэдийн attempt мөр дээр үнэн зөв.

export async function getWordSearchReport(filters?: {
  startDate?: string;
  endDate?: string;
}): Promise<ActionResult<WordSearchReportData>> {
  try {
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();

    const sd = filters?.startDate;
    const ed = filters?.endDate;
    const dateConds = [
      sd ? sql`${wordsearchAttempts.submittedAt}::date >= ${sd}::date` : undefined,
      ed ? sql`${wordsearchAttempts.submittedAt}::date <= ${ed}::date` : undefined,
    ].filter(Boolean);

    const base = and(
      eq(wordsearchAttempts.organizationId, orgId),
      eq(wordsearchAttempts.status, "submitted"),
      ...dateConds,
    );

    const empAlias = alias(users, "emp");

    const [metricsRow, byPuzzleRows, byEmployeeRows] = await Promise.all([
      db
        .select({
          attempts:       sql<number>`COUNT(*)::int`,
          distinctPuzzle: sql<number>`COUNT(DISTINCT ${wordsearchAttempts.puzzleId})::int`,
          avgScorePct:    AVG_SCORE_EXPR,
          avgTimeSeconds: AVG_TIME_EXPR,
        })
        .from(wordsearchAttempts)
        .where(base)
        .then((r) => r[0]),

      db
        .select({
          puzzleId:       wordsearchAttempts.puzzleId,
          title:          wordsearchPuzzles.title,
          takerCount:     sql<number>`COUNT(DISTINCT ${wordsearchAttempts.userId})::int`,
          avgScorePct:    AVG_SCORE_EXPR,
          avgTimeSeconds: AVG_TIME_EXPR,
          totalWords:     sql<number>`MAX(${wordsearchAttempts.totalWordsCount})::int`,
          avgFoundWords:  sql<number>`ROUND(AVG(${wordsearchAttempts.foundWordsCount}), 1)`,
        })
        .from(wordsearchAttempts)
        .innerJoin(wordsearchPuzzles, and(eq(wordsearchAttempts.puzzleId, wordsearchPuzzles.id), eq(wordsearchPuzzles.organizationId, orgId)))
        .where(base)
        .groupBy(wordsearchAttempts.puzzleId, wordsearchPuzzles.title)
        .orderBy(sql`COUNT(*) DESC`),

      db
        .select({
          userId:       wordsearchAttempts.userId,
          lastName:     empAlias.lastName,
          firstName:    empAlias.firstName,
          attemptCount: sql<number>`COUNT(*)::int`,
          avgScorePct:  AVG_SCORE_EXPR,
        })
        .from(wordsearchAttempts)
        .innerJoin(empAlias, and(eq(empAlias.id, wordsearchAttempts.userId), eq(empAlias.organizationId, orgId)))
        .where(base)
        .groupBy(wordsearchAttempts.userId, empAlias.lastName, empAlias.firstName)
        .orderBy(sql`AVG(${wordsearchAttempts.foundWordsCount}::numeric / NULLIF(${wordsearchAttempts.totalWordsCount}, 0)) DESC NULLS LAST`),
    ]);

    return {
      ok: true,
      data: {
        metrics: {
          totalPuzzles:   metricsRow?.distinctPuzzle ?? 0,
          totalAttempts:  metricsRow?.attempts ?? 0,
          avgScorePct:    roundOne(metricsRow?.avgScorePct),
          avgTimeSeconds: metricsRow?.avgTimeSeconds != null ? Number(metricsRow.avgTimeSeconds) : null,
        },
        byPuzzle: byPuzzleRows.map((r) => ({
          ...r,
          avgScorePct: roundOne(r.avgScorePct),
          avgTimeSeconds: r.avgTimeSeconds != null ? Number(r.avgTimeSeconds) : null,
          totalWords: Number(r.totalWords) || 0,
          avgFoundWords: roundOne(r.avgFoundWords),
        })),
        byEmployee: byEmployeeRows.map((r) => ({
          ...r,
          avgScorePct: roundOne(r.avgScorePct),
          sufficient: r.attemptCount >= 2,
        })),
      },
    };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.error("getWordSearchReport error:", err);
    return { ok: false, error: "Тайлан авахад алдаа гарлаа." };
  }
}

// ── getWordSearchLeaderboard ───────────────────────────────────────

export async function getWordSearchLeaderboard(puzzleId: string): Promise<ActionResult<WordSearchLeaderboardRow[]>> {
  try {
    if (!isValidUuid(puzzleId)) return { ok: false, error: "Үг олдог олдсонгүй." };
    await requirePermission("wordsearch:manage");
    const orgId = await getSessionOrgId();
    const ranked = await getWordSearchLeaderboardRows(orgId, puzzleId);
    return { ok: true, data: ranked };
  } catch (err) {
    if (err instanceof AuthError) throw err;
    console.error("getWordSearchLeaderboard error:", err);
    return { ok: false, error: "Тэргүүлэгчдийн жагсаалт татахад алдаа гарлаа." };
  }
}
