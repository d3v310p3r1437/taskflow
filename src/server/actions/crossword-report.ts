"use server";

import { db } from "@/db";
import { crosswords, crosswordAttempts } from "@/db/schema/crossword";
import { users } from "@/db/schema/users";
import { requirePermission, getSessionOrgId } from "@/lib/rbac";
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
  crosswordId:    string;
  title:          string;
  takerCount:     number;
  avgScorePct:    number | null;
  avgTimeSeconds: number | null;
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
const AVG_TIME_EXPR = sql<number | null>`ROUND(AVG(EXTRACT(EPOCH FROM (${crosswordAttempts.submittedAt} - ${crosswordAttempts.startedAt}))), 0)`;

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

    const [metricsRow, byCrosswordRows, byEmployeeRows] = await Promise.all([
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
    ]);

    return {
      ok: true,
      data: {
        metrics: {
          totalCrosswords: metricsRow?.distinctCrossword ?? 0,
          totalAttempts:   metricsRow?.attempts ?? 0,
          avgScorePct:     roundOne(metricsRow?.avgScorePct),
          avgTimeSeconds:  metricsRow?.avgTimeSeconds != null ? Number(metricsRow.avgTimeSeconds) : null,
        },
        byCrossword: byCrosswordRows.map((r) => ({
          ...r,
          avgScorePct: roundOne(r.avgScorePct),
          avgTimeSeconds: r.avgTimeSeconds != null ? Number(r.avgTimeSeconds) : null,
        })),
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
