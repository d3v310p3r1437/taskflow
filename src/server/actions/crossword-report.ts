"use server";

import { db } from "@/db";
import { crosswords, crosswordAttempts, crosswordAnswers } from "@/db/schema/crossword";
import { users } from "@/db/schema/users";
import { requirePermission, getSessionOrgId, getMyPermissions } from "@/lib/rbac";
import { type ActionResult } from "./types";
import { eq, and, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

export type CrosswordReportMetrics = {
  totalCrosswords: number;
  totalAttempts:   number;
  avgScorePct:     number | null;
  avgTimeSeconds:  number | null;
};

export type CrosswordByItemRow = {
  crosswordId:      string;
  title:            string;
  takerCount:       number;
  avgScorePct:      number | null;
  avgTimeSeconds:   number | null;
  /** Тухайн crossword-д таах ёстой нийт үгийн тоо (placements). Оролдлого байхгүй бол 0. */
  totalWords:       number;
  /** Оролдлого тус бүрийн зөв таасан үгийн тооны дундаж (нийт бус — attempt-ийн дундаж). */
  avgCorrectWords:  number | null;
};

export type CrosswordByEmployeeRow = {
  userId:       string;
  lastName:     string;
  firstName:    string;
  attemptCount: number;
  avgScorePct:  number | null;
  /** false бол ойролцоо тоо: 2-с цөөн оролдлого — дундаж оноог "хангалттай өгөгдөлгүй" гэж харуулна. */
  sufficient:   boolean;
};

export type CrosswordReportData = {
  metrics:     CrosswordReportMetrics;
  byCrossword: CrosswordByItemRow[];
  byEmployee:  CrosswordByEmployeeRow[];
};

function roundOne(v: number | string | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  const n = typeof v === "string" ? parseFloat(v) : v;
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

const AVG_SCORE_EXPR = sql<number | null>`ROUND(AVG(${crosswordAttempts.correctLettersCount}::numeric / NULLIF(${crosswordAttempts.totalLettersCount}, 0) * 100), 1)`;
// auto_finished (admin "Хаах" дарахад draft snapshot-оор албадан дуусгасан) attempt-ийн
// хугацаа = хаасан цаг - эхэлсэн цаг (бодит тоглосон хугацаа биш, ихэвчлэн хэт урт) тул
// дундаж хугацааны тооцооноос хасна — гэхдээ AVG_SCORE-д хамруулна (оноо өөрөө бодит утга).
const AVG_TIME_EXPR = sql<number | null>`ROUND(AVG(EXTRACT(EPOCH FROM (${crosswordAttempts.submittedAt} - ${crosswordAttempts.startedAt}))) FILTER (WHERE NOT ${crosswordAttempts.autoFinished}), 0)`;

// ── getCrosswordTabAvailability ───────────────────────────────────
// /quiz/report-ийн "Үгийн сүлжээ" таб харагдах эсэхийг шалгана. crossword:manage
// эрхгүй бол (мөн алдаа гарвал) false буцаана — таб зүгээр нуугдана, алдаа харуулахгүй.
// Эрхтэй бол org-д submitted attempt байгаа эсэхийг шалгана (огнооны шүүлтээс хамаарахгүй).

export async function getCrosswordTabAvailability(): Promise<boolean> {
  try {
    const perms = await getMyPermissions();
    if (!perms.includes("*") && !perms.includes("crossword:manage")) return false;

    const orgId = await getSessionOrgId();
    const row = await db
      .select({ cnt: sql<number>`COUNT(*)::int` })
      .from(crosswordAttempts)
      .where(and(eq(crosswordAttempts.organizationId, orgId), eq(crosswordAttempts.status, "submitted")))
      .then((r) => r[0]);

    return (row?.cnt ?? 0) > 0;
  } catch {
    return false;
  }
}

// ── getCrosswordReport ───────────────────────────────────────────
// Зөвхөн crossword:manage эрхтэй (org-admin/супер-админ) үзнэ — scope-based
// (quiz-report.ts-ийн resolveReportScope()) шаардлагагүй, org-ийн бүх өгөгдөл.

export async function getCrosswordReport(filters?: {
  startDate?: string;
  endDate?: string;
}): Promise<ActionResult<CrosswordReportData>> {
  try {
    await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const sd = filters?.startDate;
    const ed = filters?.endDate;
    const dateConds = [
      sd ? sql`${crosswordAttempts.submittedAt}::date >= ${sd}::date` : undefined,
      ed ? sql`${crosswordAttempts.submittedAt}::date <= ${ed}::date` : undefined,
    ].filter(Boolean);

    const base = and(
      eq(crosswordAttempts.organizationId, orgId),
      eq(crosswordAttempts.status, "submitted"),
      ...dateConds,
    );

    const empAlias = alias(users, "emp");

    // Оролдлого тус бүрийн таах ёстой/зөв таасан ҮГИЙН тоо (crossword_answers-аас — үсэг биш
    // үг бүрээр, submitCrosswordAnswers ЗАЛГАМЖЛАЛТАЙГААР placement бүрд 1 мөр бичдэг тул
    // COUNT(*) = тухайн attempt-ийн таах ёстой нийт үг). crosswordId-аар дундажлана.
    const attemptWordStats = db
      .select({
        crosswordId:  crosswordAttempts.crosswordId,
        attemptId:    crosswordAttempts.id,
        correctWords: sql<number>`COUNT(*) FILTER (WHERE ${crosswordAnswers.isCorrect})`.as("correct_words"),
        totalWords:   sql<number>`COUNT(*)`.as("total_words"),
      })
      .from(crosswordAttempts)
      .innerJoin(crosswordAnswers, eq(crosswordAnswers.attemptId, crosswordAttempts.id))
      .where(base)
      .groupBy(crosswordAttempts.crosswordId, crosswordAttempts.id)
      .as("attempt_word_stats");

    const [metricsRow, byCrosswordRows, byEmployeeRows, wordStatsRows] = await Promise.all([
      db
        .select({
          attempts:          sql<number>`COUNT(*)::int`,
          distinctCrossword: sql<number>`COUNT(DISTINCT ${crosswordAttempts.crosswordId})::int`,
          avgScorePct:       AVG_SCORE_EXPR,
          avgTimeSeconds:    AVG_TIME_EXPR,
        })
        .from(crosswordAttempts)
        .where(base)
        .then((r) => r[0]),

      db
        .select({
          crosswordId:    crosswordAttempts.crosswordId,
          title:          crosswords.title,
          takerCount:     sql<number>`COUNT(DISTINCT ${crosswordAttempts.userId})::int`,
          avgScorePct:    AVG_SCORE_EXPR,
          avgTimeSeconds: AVG_TIME_EXPR,
        })
        .from(crosswordAttempts)
        .innerJoin(crosswords, and(eq(crosswordAttempts.crosswordId, crosswords.id), eq(crosswords.organizationId, orgId)))
        .where(base)
        .groupBy(crosswordAttempts.crosswordId, crosswords.title)
        .orderBy(sql`COUNT(*) DESC`),

      db
        .select({
          userId:       crosswordAttempts.userId,
          lastName:     empAlias.lastName,
          firstName:    empAlias.firstName,
          attemptCount: sql<number>`COUNT(*)::int`,
          avgScorePct:  AVG_SCORE_EXPR,
        })
        .from(crosswordAttempts)
        .innerJoin(empAlias, and(eq(empAlias.id, crosswordAttempts.userId), eq(empAlias.organizationId, orgId)))
        .where(base)
        .groupBy(crosswordAttempts.userId, empAlias.lastName, empAlias.firstName)
        .orderBy(sql`AVG(${crosswordAttempts.correctLettersCount}::numeric / NULLIF(${crosswordAttempts.totalLettersCount}, 0)) DESC NULLS LAST`),

      db
        .select({
          crosswordId:     attemptWordStats.crosswordId,
          avgCorrectWords: sql<number>`ROUND(AVG(${attemptWordStats.correctWords}), 1)`,
          totalWords:      sql<number>`MAX(${attemptWordStats.totalWords})::int`,
        })
        .from(attemptWordStats)
        .groupBy(attemptWordStats.crosswordId),
    ]);

    const wordStatsByCrossword = new Map(wordStatsRows.map((r) => [r.crosswordId, r]));

    return {
      ok: true,
      data: {
        metrics: {
          totalCrosswords: metricsRow?.distinctCrossword ?? 0,
          totalAttempts:   metricsRow?.attempts ?? 0,
          avgScorePct:     roundOne(metricsRow?.avgScorePct),
          avgTimeSeconds:  metricsRow?.avgTimeSeconds != null ? Number(metricsRow.avgTimeSeconds) : null,
        },
        byCrossword: byCrosswordRows.map((r) => {
          const ws = wordStatsByCrossword.get(r.crosswordId);
          return {
            ...r,
            avgScorePct: roundOne(r.avgScorePct),
            avgTimeSeconds: r.avgTimeSeconds != null ? Number(r.avgTimeSeconds) : null,
            totalWords: ws ? Number(ws.totalWords) : 0,
            avgCorrectWords: ws ? roundOne(ws.avgCorrectWords) : null,
          };
        }),
        byEmployee: byEmployeeRows.map((r) => ({
          ...r,
          avgScorePct: roundOne(r.avgScorePct),
          sufficient: r.attemptCount >= 2,
        })),
      },
    };
  } catch (err) {
    console.error("getCrosswordReport error:", err);
    return { ok: false, error: "Тайлан авахад алдаа гарлаа." };
  }
}

// ── getCrosswordLeaderboard ───────────────────────────────────────
// Тухайн НЭГ crossword-ийн бүх дуусгасан оролдлогыг оноогоор (буурахаар),
// тэнцвэл хугацаагаар (багасгаараар — хурдан давуу) эрэмбэлнэ. 1 дуудалт =
// 1 query (N+1 биш) — тайлангийн мөр дарахад lazy ачаална.

export type CrosswordLeaderboardRow = {
  userId:              string;
  lastName:            string;
  firstName:           string;
  score:               number;
  correctLettersCount: number;
  totalLettersCount:   number;
  /** Тухайн хүний энэ оролдлого дахь зөв таасан ҮГИЙН тоо (crossword_answers-аас). */
  correctWordsCount:   number;
  /** Тухайн crossword-д таах ёстой нийт ҮГИЙН тоо. */
  totalWordsCount:     number;
  elapsedSeconds:       number;
  submittedAt:          Date;
};

export async function getCrosswordLeaderboard(crosswordId: string): Promise<ActionResult<CrosswordLeaderboardRow[]>> {
  try {
    await requirePermission("crossword:manage");
    const orgId = await getSessionOrgId();

    const rows = await db
      .select({
        userId:              crosswordAttempts.userId,
        lastName:            users.lastName,
        firstName:           users.firstName,
        score:               crosswordAttempts.score,
        correctLettersCount: crosswordAttempts.correctLettersCount,
        totalLettersCount:   crosswordAttempts.totalLettersCount,
        correctWordsCount:   sql<number>`COUNT(${crosswordAnswers.id}) FILTER (WHERE ${crosswordAnswers.isCorrect})::int`,
        totalWordsCount:     sql<number>`COUNT(${crosswordAnswers.id})::int`,
        startedAt:           crosswordAttempts.startedAt,
        submittedAt:         crosswordAttempts.submittedAt,
      })
      .from(crosswordAttempts)
      .innerJoin(users, and(eq(users.id, crosswordAttempts.userId), eq(users.organizationId, orgId)))
      .leftJoin(crosswordAnswers, eq(crosswordAnswers.attemptId, crosswordAttempts.id))
      .where(and(
        eq(crosswordAttempts.crosswordId, crosswordId),
        eq(crosswordAttempts.organizationId, orgId),
        eq(crosswordAttempts.status, "submitted"),
      ))
      .groupBy(
        crosswordAttempts.id, crosswordAttempts.userId, users.lastName, users.firstName,
        crosswordAttempts.score, crosswordAttempts.correctLettersCount, crosswordAttempts.totalLettersCount,
        crosswordAttempts.startedAt, crosswordAttempts.submittedAt,
      );

    const ranked = rows
      .map((r) => ({
        userId: r.userId, lastName: r.lastName, firstName: r.firstName,
        score: r.score, correctLettersCount: r.correctLettersCount, totalLettersCount: r.totalLettersCount,
        correctWordsCount: r.correctWordsCount, totalWordsCount: r.totalWordsCount,
        elapsedSeconds: r.submittedAt ? Math.max(0, Math.round((r.submittedAt.getTime() - r.startedAt.getTime()) / 1000)) : 0,
        submittedAt: r.submittedAt ?? r.startedAt,
      }))
      .sort((a, b) => b.score - a.score || a.elapsedSeconds - b.elapsedSeconds);

    return { ok: true, data: ranked };
  } catch (err) {
    console.error("getCrosswordLeaderboard error:", err);
    return { ok: false, error: "Тэргүүлэгчдийн жагсаалт татахад алдаа гарлаа." };
  }
}
