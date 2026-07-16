"use server";

import { db } from "@/db";
import {
  quizzes, quizAttempts, quizAttemptQuestions, quizQuestions, quizCategories,
  liveSessions, liveParticipants,
} from "@/db/schema/quiz";
import { users, userOrgUnits } from "@/db/schema/users";
import {
  requireSession,
  getSessionOrgId,
  getMyPermissions,
  getUnitScopeIds,
  AuthError,
} from "@/lib/rbac";
import { type ActionResult } from "./types";
import { eq, and, inArray, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

// ── Public types ──────────────────────────────────────────────
// 3-level scoped report:
//   hr:read / * → org-wide
//   hr:read:unit → own unit + descendants (PRIMARY unit only)
//   any session  → self (own stats)
// Standard (энгийн, 0–100%) ба Live (уралдаан, speed-score) ЯЛГАЖ харуулна —
// дундаж %-д live оноог НЭГ ч оруулахгүй (өөр шкал).

export type QuizReportMetrics = {
  totalQuizzes:     number;       // distinct standard + live quizzes with activity (нийт тест)
  standardAttempts: number;       // submitted/expired standard attempts (энгийн өгсөн)
  liveParticipants: number;       // live participations (уралдаан оролцсон)
  passedCount:      number;       // passed standard attempts
  avgScorePct:      number | null; // avg % of standard attempts (energy only)
};

export type QuizStandardQuizRow = {
  quizId:       string;
  title:        string;
  takerCount:   number;   // distinct users
  attemptCount: number;
  passedCount:  number;   // passed attempts
  avgScorePct:  number | null;
};

export type QuizStandardEmployeeRow = {
  userId:       string;
  lastName:     string;
  firstName:    string;
  quizCount:    number;   // distinct quizzes taken
  attemptCount: number;
  passedCount:  number;   // passed attempts
  avgScorePct:  number | null;
};

export type QuizLiveSessionRow = {
  sessionId:        string;
  quizTitle:        string;
  startedAt:        Date | null;
  participantCount: number;
  avgScore:         number | null;
  maxScore:         number;
};

export type QuizLiveEmployeeRow = {
  userId:       string;
  lastName:     string;
  firstName:    string;
  sessionCount: number;
  avgScore:     number | null;
  bestScore:    number;
};

export type QuizResultChartRow = {
  title:       string;
  avgScorePct: number;
  passRate:    number;   // 0–100
};

export type QuizCategoryRow = {
  category: string;
  correct:  number;
  total:    number;
  accuracy: number;      // 0–100
};

export type QuizTrendRow = {
  month:         string;
  standardCount: number;
  liveCount:     number;
};

export type QuizReportData = {
  scope:              "org" | "unit" | "self";
  metrics:            QuizReportMetrics;
  standardByQuiz:     QuizStandardQuizRow[];
  standardByEmployee: QuizStandardEmployeeRow[];
  liveBySession:      QuizLiveSessionRow[];
  liveByEmployee:     QuizLiveEmployeeRow[];
  resultChart:        QuizResultChartRow[];
  categoryChart:      QuizCategoryRow[];
  trend:              QuizTrendRow[];
};

function emptyReport(scope: "org" | "unit" | "self"): QuizReportData {
  return {
    scope,
    metrics:            { totalQuizzes: 0, standardAttempts: 0, liveParticipants: 0, passedCount: 0, avgScorePct: null },
    standardByQuiz:     [],
    standardByEmployee: [],
    liveBySession:      [],
    liveByEmployee:     [],
    resultChart:        [],
    categoryChart:      [],
    trend:              [],
  };
}

const roundOne = (n: number | null | undefined): number | null =>
  n == null ? null : Math.round(Number(n) * 10) / 10;

export async function getQuizReport(filters?: {
  startDate?: string;
  endDate?:   string;
}): Promise<ActionResult<QuizReportData>> {
  try {
    const session = await requireSession();
    const userId  = session.user.id;
    const orgId   = await getSessionOrgId();

    // ── 3-level permission resolution ─────────────────────────
    const perms       = await getMyPermissions();
    const hasOrgRead  = perms.includes("*") || perms.includes("hr:read");
    const hasUnitRead = !hasOrgRead && perms.includes("hr:read:unit");

    let scope: "org" | "unit" | "self" = "self";
    // scopeUserIds === null → org-wide (no user restriction)
    let scopeUserIds: string[] | null = null;

    if (hasOrgRead) {
      scope = "org";
      scopeUserIds = null;
    } else if (hasUnitRead) {
      scope = "unit";
      const scopeUnitIds = await getUnitScopeIds(userId, orgId);
      if (scopeUnitIds.length === 0) return { ok: true, data: emptyReport("unit") };

      const unitUserRows = await db
        .select({ uid: userOrgUnits.userId })
        .from(userOrgUnits)
        .innerJoin(
          users,
          and(
            eq(users.id, userOrgUnits.userId),
            eq(users.organizationId, orgId),
            eq(users.isActive, true),
          ),
        )
        .where(and(
          inArray(userOrgUnits.orgUnitId, scopeUnitIds),
          eq(userOrgUnits.isPrimary, true),
        ));
      const ids = unitUserRows.map((r) => r.uid);
      if (ids.length === 0) return { ok: true, data: emptyReport("unit") };
      scopeUserIds = ids;
    } else {
      scope = "self";
      scopeUserIds = [userId];
    }

    // User-scope conditions per table (undefined = org-wide, no restriction)
    const stdUserCond  = scopeUserIds ? inArray(quizAttempts.userId, scopeUserIds) : undefined;
    const liveUserCond = scopeUserIds ? inArray(liveParticipants.userId, scopeUserIds) : undefined;

    // ── Date range (sentinel defaults so FILTER always valid) ──
    const sd = filters?.startDate;
    const ed = filters?.endDate;

    const stdDateConds = [
      sd ? sql`${quizAttempts.submittedAt}::date >= ${sd}::date` : undefined,
      ed ? sql`${quizAttempts.submittedAt}::date <= ${ed}::date` : undefined,
    ].filter(Boolean);

    // Live activity dated by session start (fallback create)
    const liveDateExpr = sql`COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt})::date`;
    const liveDateConds = [
      sd ? sql`${liveDateExpr} >= ${sd}::date` : undefined,
      ed ? sql`${liveDateExpr} <= ${ed}::date` : undefined,
    ].filter(Boolean);

    // ── Base filters ───────────────────────────────────────────
    // Standard: submitted/expired attempts only (тест өгсөн).
    // mode="standard"-ыг quizzes join-оор дахин баталгаажуулна (DiD — quizAttempts
    // одоо зөвхөн standard-ыг бичдэг ч ирээдүйд бохирдохоос сэргийлнэ). Ашиглах
    // бүх query нь quizzes-тэй join хийсэн байх ёстой.
    const baseStd = and(
      eq(quizAttempts.organizationId, orgId),
      eq(quizzes.mode, "standard"),
      inArray(quizAttempts.status, ["submitted", "expired"]),
      stdUserCond,
      ...stdDateConds,
    );
    const baseLive = and(
      eq(liveParticipants.organizationId, orgId),
      liveUserCond,
      ...liveDateConds,
    );

    const empAlias = alias(users, "emp");

    // ── Parallel queries ───────────────────────────────────────
    const [
      stdMetricsRow,
      liveMetricsRow,
      byQuizRows,
      byEmployeeRows,
      liveSessionRows,
      liveEmployeeRows,
      categoryRows,
      stdTrendRows,
      liveTrendRows,
    ] = await Promise.all([
      // 1. Standard metrics
      db
        .select({
          attempts:      sql<number>`COUNT(*)::int`,
          passed:        sql<number>`COUNT(*) FILTER (WHERE ${quizAttempts.passed})::int`,
          avgPct:        sql<number | null>`ROUND(AVG(${quizAttempts.percentage}), 1)`,
          distinctQuiz:  sql<number>`COUNT(DISTINCT ${quizAttempts.quizId})::int`,
        })
        .from(quizAttempts)
        .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
        .where(baseStd)
        .then((r) => r[0]),

      // 2. Live metrics
      db
        .select({
          participants: sql<number>`COUNT(*)::int`,
          distinctQuiz: sql<number>`COUNT(DISTINCT ${liveSessions.quizId})::int`,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .where(baseLive)
        .then((r) => r[0]),

      // 3. Standard by quiz
      db
        .select({
          quizId:       quizAttempts.quizId,
          title:        quizzes.title,
          takerCount:   sql<number>`COUNT(DISTINCT ${quizAttempts.userId})::int`,
          attemptCount: sql<number>`COUNT(*)::int`,
          passedCount:  sql<number>`COUNT(*) FILTER (WHERE ${quizAttempts.passed})::int`,
          avgPct:       sql<number | null>`ROUND(AVG(${quizAttempts.percentage}), 1)`,
        })
        .from(quizAttempts)
        .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
        .where(baseStd)
        .groupBy(quizAttempts.quizId, quizzes.title)
        .orderBy(sql`COUNT(*) DESC`),

      // 4. Standard by employee
      db
        .select({
          userId:       quizAttempts.userId,
          lastName:     empAlias.lastName,
          firstName:    empAlias.firstName,
          quizCount:    sql<number>`COUNT(DISTINCT ${quizAttempts.quizId})::int`,
          attemptCount: sql<number>`COUNT(*)::int`,
          passedCount:  sql<number>`COUNT(*) FILTER (WHERE ${quizAttempts.passed})::int`,
          avgPct:       sql<number | null>`ROUND(AVG(${quizAttempts.percentage}), 1)`,
        })
        .from(quizAttempts)
        .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
        .innerJoin(empAlias, eq(empAlias.id, quizAttempts.userId))
        .where(baseStd)
        .groupBy(quizAttempts.userId, empAlias.lastName, empAlias.firstName)
        .orderBy(sql`AVG(${quizAttempts.percentage}) DESC NULLS LAST`),

      // 5. Live by session
      db
        .select({
          sessionId:        liveParticipants.sessionId,
          quizTitle:        quizzes.title,
          startedAt:        liveSessions.startedAt,
          participantCount: sql<number>`COUNT(*)::int`,
          avgScore:         sql<number | null>`ROUND(AVG(${liveParticipants.totalScore}), 1)`,
          maxScore:         sql<number>`COALESCE(MAX(${liveParticipants.totalScore}), 0)::int`,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .innerJoin(quizzes, eq(liveSessions.quizId, quizzes.id))
        .where(baseLive)
        .groupBy(liveParticipants.sessionId, quizzes.title, liveSessions.startedAt)
        .orderBy(sql`${liveSessions.startedAt} DESC NULLS LAST`),

      // 6. Live by employee
      db
        .select({
          userId:       liveParticipants.userId,
          lastName:     empAlias.lastName,
          firstName:    empAlias.firstName,
          sessionCount: sql<number>`COUNT(DISTINCT ${liveParticipants.sessionId})::int`,
          avgScore:     sql<number | null>`ROUND(AVG(${liveParticipants.totalScore}), 1)`,
          bestScore:    sql<number>`COALESCE(MAX(${liveParticipants.totalScore}), 0)::int`,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .innerJoin(empAlias, eq(empAlias.id, liveParticipants.userId))
        .where(baseLive)
        .groupBy(liveParticipants.userId, empAlias.lastName, empAlias.firstName)
        .orderBy(sql`AVG(${liveParticipants.totalScore}) DESC NULLS LAST`),

      // 7. Category performance (standard attempts only)
      db
        .select({
          category: quizCategories.name,
          correct:  sql<number>`COUNT(*) FILTER (WHERE ${quizAttemptQuestions.isCorrect})::int`,
          total:    sql<number>`COUNT(*)::int`,
        })
        .from(quizAttemptQuestions)
        .innerJoin(quizAttempts, eq(quizAttemptQuestions.attemptId, quizAttempts.id))
        .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
        .innerJoin(quizQuestions, eq(quizAttemptQuestions.questionId, quizQuestions.id))
        .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
        .where(baseStd)
        .groupBy(quizCategories.name)
        .orderBy(sql`COUNT(*) DESC`),

      // 8a. Standard trend by submitted month
      db
        .select({
          month: sql<string>`TO_CHAR(${quizAttempts.submittedAt}, 'YYYY-MM')`,
          cnt:   sql<number>`COUNT(*)::int`,
        })
        .from(quizAttempts)
        .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
        .where(baseStd)
        .groupBy(sql`TO_CHAR(${quizAttempts.submittedAt}, 'YYYY-MM')`)
        .orderBy(sql`TO_CHAR(${quizAttempts.submittedAt}, 'YYYY-MM')`),

      // 8b. Live trend by session month
      db
        .select({
          month: sql<string>`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM')`,
          cnt:   sql<number>`COUNT(*)::int`,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .where(baseLive)
        .groupBy(sql`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM')`)
        .orderBy(sql`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM')`),
    ]);

    // ── Merge trend series ─────────────────────────────────────
    const trendMap = new Map<string, { standardCount: number; liveCount: number }>();
    for (const r of stdTrendRows) {
      if (!r.month) continue;
      trendMap.set(r.month, { standardCount: r.cnt, liveCount: 0 });
    }
    for (const r of liveTrendRows) {
      if (!r.month) continue;
      const e = trendMap.get(r.month) ?? { standardCount: 0, liveCount: 0 };
      e.liveCount = r.cnt;
      trendMap.set(r.month, e);
    }
    const trend: QuizTrendRow[] = Array.from(trendMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([month, c]) => ({ month, ...c }));

    const standardByQuiz: QuizStandardQuizRow[] = byQuizRows.map((r) => ({
      quizId:       r.quizId,
      title:        r.title,
      takerCount:   r.takerCount,
      attemptCount: r.attemptCount,
      passedCount:  r.passedCount,
      avgScorePct:  roundOne(r.avgPct),
    }));

    return {
      ok: true,
      data: {
        scope,
        metrics: {
          totalQuizzes:     (stdMetricsRow?.distinctQuiz ?? 0) + (liveMetricsRow?.distinctQuiz ?? 0),
          standardAttempts: stdMetricsRow?.attempts ?? 0,
          liveParticipants: liveMetricsRow?.participants ?? 0,
          passedCount:      stdMetricsRow?.passed ?? 0,
          avgScorePct:      roundOne(stdMetricsRow?.avgPct),
        },
        standardByQuiz,
        standardByEmployee: byEmployeeRows.map((r) => ({
          userId:       r.userId,
          lastName:     r.lastName,
          firstName:    r.firstName,
          quizCount:    r.quizCount,
          attemptCount: r.attemptCount,
          passedCount:  r.passedCount,
          avgScorePct:  roundOne(r.avgPct),
        })),
        liveBySession: liveSessionRows.map((r) => ({
          sessionId:        r.sessionId,
          quizTitle:        r.quizTitle,
          startedAt:        r.startedAt,
          participantCount: r.participantCount,
          avgScore:         roundOne(r.avgScore),
          maxScore:         r.maxScore,
        })),
        liveByEmployee: liveEmployeeRows.map((r) => ({
          userId:       r.userId,
          lastName:     r.lastName,
          firstName:    r.firstName,
          sessionCount: r.sessionCount,
          avgScore:     roundOne(r.avgScore),
          bestScore:    r.bestScore,
        })),
        // Chart: top standard quizzes by activity (avg % + pass rate)
        resultChart: standardByQuiz.slice(0, 10).map((r) => ({
          title:       r.title,
          avgScorePct: r.avgScorePct ?? 0,
          passRate:    r.attemptCount > 0 ? Math.round((r.passedCount / r.attemptCount) * 100) : 0,
        })),
        categoryChart: categoryRows.map((r) => ({
          category: r.category,
          correct:  r.correct,
          total:    r.total,
          accuracy: r.total > 0 ? Math.round((r.correct / r.total) * 100) : 0,
        })),
        trend,
      },
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "Тайлан авахад алдаа гарлаа." };
  }
}
