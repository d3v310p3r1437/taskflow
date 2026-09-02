"use server";

import { db } from "@/db";
import {
  quizzes, quizAttempts, quizAttemptQuestions, quizQuestions, quizCategories, quizAnswers,
  liveSessions, liveParticipants, liveAnswers, liveSessionQuestions,
} from "@/db/schema/quiz";
import { users, userOrgUnits } from "@/db/schema/users";
import {
  requireSession,
  getSessionOrgId,
  getMyPermissions,
  getUnitScopeIds,
  requirePermission,
  AuthError,
} from "@/lib/rbac";
import { getLeaderboard, type LeaderboardEntry } from "@/lib/live-quiz-queries";
import { getCrosswordTabAvailability } from "./crossword-report";
import { getWordSearchTabAvailability } from "./wordsearch-report";
import { type ActionResult } from "./types";
import { eq, and, inArray, asc, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

// ── Shared 3-level scope resolution ───────────────────────────
// hr:read / * → org-wide (scopeUserIds = null)
// hr:read:unit → own primary unit + descendants (scopeUserIds = [uids])
// otherwise    → self (scopeUserIds = [userId])
// scopeUserIds === []  → scope resolved but no users → каллер empty буцаана.
type ReportScope = {
  userId:       string;
  orgId:        string;
  scope:        "org" | "unit" | "self";
  scopeUserIds: string[] | null;
};

async function resolveReportScope(): Promise<ReportScope> {
  const session = await requireSession();
  const userId  = session.user.id;
  const orgId   = await getSessionOrgId();

  const perms       = await getMyPermissions();
  const hasOrgRead  = perms.includes("*") || perms.includes("hr:read");
  const hasUnitRead = !hasOrgRead && perms.includes("hr:read:unit");

  if (hasOrgRead) {
    return { userId, orgId, scope: "org", scopeUserIds: null };
  }
  if (hasUnitRead) {
    const scopeUnitIds = await getUnitScopeIds(userId, orgId);
    if (scopeUnitIds.length === 0) {
      return { userId, orgId, scope: "unit", scopeUserIds: [] };
    }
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
    return { userId, orgId, scope: "unit", scopeUserIds: unitUserRows.map((r) => r.uid) };
  }
  return { userId, orgId, scope: "self", scopeUserIds: [userId] };
}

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
    const { orgId, scope, scopeUserIds } = await resolveReportScope();
    if (scopeUserIds !== null && scopeUserIds.length === 0) {
      return { ok: true, data: emptyReport(scope) };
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

// ════════════════════════════════════════════════════════════════
// Tab availability — аль төрөлд өгөгдөл байгааг client-д мэдэгдэнэ.
// Огнооны шүүлтээс хамаарахгүй (таб тогтвортой байх ёстой).
// ════════════════════════════════════════════════════════════════

export type QuizTabAvailability = {
  live:       boolean;
  crossword:  boolean;
  wordsearch: boolean;
  standard:   boolean;
  compliance: boolean;
  practice:   boolean;
};

export async function getQuizTabAvailability(): Promise<ActionResult<QuizTabAvailability>> {
  try {
    const { orgId, scopeUserIds } = await resolveReportScope();
    const empty: QuizTabAvailability = { live: false, crossword: false, wordsearch: false, standard: false, compliance: false, practice: false };
    if (scopeUserIds !== null && scopeUserIds.length === 0) {
      return { ok: true, data: empty };
    }

    const stdUserCond  = scopeUserIds ? inArray(quizAttempts.userId, scopeUserIds) : undefined;
    const liveUserCond = scopeUserIds ? inArray(liveParticipants.userId, scopeUserIds) : undefined;

    const [modeRows, liveRow, crosswordAvailable, wordsearchAvailable] = await Promise.all([
      db
        .select({ mode: quizzes.mode, cnt: sql<number>`COUNT(*)::int` })
        .from(quizAttempts)
        .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
        .where(and(
          eq(quizAttempts.organizationId, orgId),
          inArray(quizAttempts.status, ["submitted", "expired"]),
          stdUserCond,
        ))
        .groupBy(quizzes.mode),
      db
        .select({ cnt: sql<number>`COUNT(*)::int` })
        .from(liveParticipants)
        .where(and(eq(liveParticipants.organizationId, orgId), liveUserCond))
        .then((r) => r[0]),
      getCrosswordTabAvailability(),
      getWordSearchTabAvailability(),
    ]);

    const byMode = new Map(modeRows.map((r) => [r.mode, r.cnt]));
    return {
      ok: true,
      data: {
        live:       (liveRow?.cnt ?? 0) > 0,
        crossword:  crosswordAvailable,
        wordsearch: wordsearchAvailable,
        standard:   (byMode.get("standard")   ?? 0) > 0,
        compliance: (byMode.get("compliance") ?? 0) > 0,
        practice:   (byMode.get("practice")   ?? 0) > 0,
      },
    };
  } catch {
    return { ok: false, error: "Таб мэдээлэл авахад алдаа гарлаа." };
  }
}

// ════════════════════════════════════════════════════════════════
// Уралдааны (live) цогц тайлан
// ════════════════════════════════════════════════════════════════

export type LiveLeaderRow = {
  userId:         string;
  name:           string;
  avgScore:       number | null;   // нийт дундаж оноо
  avgPerQuestion: number | null;   // 1 асуултын дундаж оноо (session тэнцүү жинтэй)
  bestScore:      number;
  sessionCount:   number;
};

export type LiveHighlight = { name: string; value: number; sub?: string } | null;

export type LiveReportData = {
  scope:                     "org" | "unit" | "self";
  totalSessions:             number;
  uniqueParticipants:        number;
  avgParticipantsPerSession: number | null;
  avgCorrectPct:             number | null;
  topAvgEmployee:            LiveHighlight;   // хамгийн өндөр НИЙТ дундаж (≥2 уралдаан)
  topAvgPerQEmployee:        LiveHighlight;   // хамгийн өндөр 1 АСУУЛТЫН дундаж (≥2 уралдаан)
  topSingleScore:            LiveHighlight;   // нэг уралдаанд авсан дээд оноо
  mostActiveEmployee:        LiveHighlight;   // хамгийн олон уралдаанд оролцсон
  longestSession:            LiveHighlight;   // хамгийн урт хугацаатай (сек)
  shortestSession:           LiveHighlight;   // хамгийн богино хугацаатай (сек)
  sessions:                  QuizLiveSessionRow[];
  employees:                 LiveLeaderRow[]; // бүх ажилтны aggregate (сонгогч + хувийн карт; slice-гүй)
  topByAvg:                  LiveLeaderRow[]; // эхний 5, нийт дундаж оноогоор
  topByPerQ:                 LiveLeaderRow[]; // эхний 5, 1 асуултын дундаж оноогоор
  topByBest:                 LiveLeaderRow[]; // эхний 5, дээд оноогоор
  categories:                QuizCategoryRow[];
  trendMonthly:              { label: string; count: number }[];
  trendDaily:                { label: string; count: number }[];
};

function emptyLiveReport(scope: "org" | "unit" | "self"): LiveReportData {
  return {
    scope,
    totalSessions: 0, uniqueParticipants: 0, avgParticipantsPerSession: null, avgCorrectPct: null,
    topAvgEmployee: null, topAvgPerQEmployee: null, topSingleScore: null, mostActiveEmployee: null,
    longestSession: null, shortestSession: null,
    sessions: [], employees: [], topByAvg: [], topByPerQ: [], topByBest: [], categories: [], trendMonthly: [], trendDaily: [],
  };
}

export async function getLiveQuizReport(filters?: {
  startDate?: string;
  endDate?:   string;
}): Promise<ActionResult<LiveReportData>> {
  try {
    const { orgId, scope, scopeUserIds } = await resolveReportScope();
    if (scopeUserIds !== null && scopeUserIds.length === 0) {
      return { ok: true, data: emptyLiveReport(scope) };
    }

    const liveUserCond = scopeUserIds ? inArray(liveParticipants.userId, scopeUserIds) : undefined;

    const sd = filters?.startDate;
    const ed = filters?.endDate;
    const liveDateExpr = sql`COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt})::date`;
    const liveDateConds = [
      sd ? sql`${liveDateExpr} >= ${sd}::date` : undefined,
      ed ? sql`${liveDateExpr} <= ${ed}::date` : undefined,
    ].filter(Boolean);

    // liveParticipants-д тулгуурласан scope (session-ыг оролцогчоор нь хамруулна)
    const baseLive = and(
      eq(liveParticipants.organizationId, orgId),
      liveUserCond,
      ...liveDateConds,
    );

    const empAlias = alias(users, "emp");
    const fullName = sql<string>`${empAlias.lastName} || ' ' || ${empAlias.firstName}`;

    // Session бүрийн асуултын тоо (1 асуултын дундаж оноо тооцоход)
    const sessQ = db
      .select({
        sessionId: liveSessionQuestions.sessionId,
        qcount:    sql<number>`COUNT(*)::int`.as("qcount"),
      })
      .from(liveSessionQuestions)
      .where(eq(liveSessionQuestions.organizationId, orgId))
      .groupBy(liveSessionQuestions.sessionId)
      .as("sessq");

    // Оролцогч тухайн session-д хариулах боломжтой байсан асуултын тоо
    // (дунд ортол joinedAtQuestionIndex-ээр хасна, доод хязгаар 1).
    const eligibleQ = sql`GREATEST(${sessQ.qcount} - ${liveParticipants.joinedAtQuestionIndex}, 1)`;

    const [
      summaryRow,
      employeeRows,
      topSingleRow,
      correctRow,
      sessionRows,
      categoryRows,
      trendMonthlyRows,
      trendDailyRows,
    ] = await Promise.all([
      // 1. Нэгдсэн тоон үзүүлэлт
      db
        .select({
          sessions:       sql<number>`COUNT(DISTINCT ${liveParticipants.sessionId})::int`,
          participations: sql<number>`COUNT(*)::int`,
          uniqueUsers:    sql<number>`COUNT(DISTINCT ${liveParticipants.userId})::int`,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .where(baseLive)
        .then((r) => r[0]),

      // 2. Ажилтнаар (topAvg ≥2, mostActive, leaderboard-ууд энэ мөрөөс)
      db
        .select({
          userId:         liveParticipants.userId,
          name:           fullName,
          avgScore:       sql<number | null>`ROUND(AVG(${liveParticipants.totalScore}), 1)`,
          avgPerQuestion: sql<number | null>`ROUND(AVG(${liveParticipants.totalScore}::numeric / ${eligibleQ}), 1)`,
          bestScore:      sql<number>`COALESCE(MAX(${liveParticipants.totalScore}), 0)::int`,
          sessionCount:   sql<number>`COUNT(DISTINCT ${liveParticipants.sessionId})::int`,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .innerJoin(sessQ, eq(sessQ.sessionId, liveParticipants.sessionId))
        .innerJoin(empAlias, eq(empAlias.id, liveParticipants.userId))
        .where(baseLive)
        .groupBy(liveParticipants.userId, empAlias.lastName, empAlias.firstName),

      // 3. Нэг уралдаанд авсан дээд оноо (эзэнтэй нь)
      db
        .select({
          name:      fullName,
          score:     liveParticipants.totalScore,
          quizTitle: quizzes.title,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .innerJoin(quizzes, eq(liveSessions.quizId, quizzes.id))
        .innerJoin(empAlias, eq(empAlias.id, liveParticipants.userId))
        .where(baseLive)
        .orderBy(sql`${liveParticipants.totalScore} DESC`)
        .limit(1)
        .then((r) => r[0]),

      // 4. Дундаж зөв хариултын хувь (liveAnswers)
      db
        .select({
          correct: sql<number>`COUNT(*) FILTER (WHERE ${liveAnswers.isCorrect})::int`,
          total:   sql<number>`COUNT(*)::int`,
        })
        .from(liveAnswers)
        .innerJoin(liveParticipants, eq(liveAnswers.participantId, liveParticipants.id))
        .innerJoin(liveSessions, eq(liveAnswers.sessionId, liveSessions.id))
        .where(baseLive)
        .then((r) => r[0]),

      // 5. Уралдаан тус бүрээр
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

      // 6. Ангиллаар зөв хариултын хувь (live)
      db
        .select({
          category: quizCategories.name,
          correct:  sql<number>`COUNT(*) FILTER (WHERE ${liveAnswers.isCorrect})::int`,
          total:    sql<number>`COUNT(*)::int`,
        })
        .from(liveAnswers)
        .innerJoin(liveParticipants, eq(liveAnswers.participantId, liveParticipants.id))
        .innerJoin(liveSessions, eq(liveAnswers.sessionId, liveSessions.id))
        .innerJoin(quizQuestions, eq(liveAnswers.questionId, quizQuestions.id))
        .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
        .where(baseLive)
        .groupBy(quizCategories.name)
        .orderBy(sql`COUNT(*) DESC`),

      // 7a. Сар бүрийн идэвхжил (distinct sessions)
      db
        .select({
          label: sql<string>`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM')`,
          cnt:   sql<number>`COUNT(DISTINCT ${liveParticipants.sessionId})::int`,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .where(baseLive)
        .groupBy(sql`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM')`)
        .orderBy(sql`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM')`),

      // 7b. Өдөр бүрийн идэвхжил (distinct sessions)
      db
        .select({
          label: sql<string>`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM-DD')`,
          cnt:   sql<number>`COUNT(DISTINCT ${liveParticipants.sessionId})::int`,
        })
        .from(liveParticipants)
        .innerJoin(liveSessions, eq(liveParticipants.sessionId, liveSessions.id))
        .where(baseLive)
        .groupBy(sql`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM-DD')`)
        .orderBy(sql`TO_CHAR(COALESCE(${liveSessions.startedAt}, ${liveSessions.createdAt}), 'YYYY-MM-DD')`),
    ]);

    // ── Хугацаа (session бүрийн durationSeconds нийлбэр) — scope-той session-ууд дээр
    const sessionIds = sessionRows.map((r) => r.sessionId);
    const titleById  = new Map(sessionRows.map((r) => [r.sessionId, r.quizTitle]));
    const durRows = sessionIds.length
      ? await db
          .select({
            sessionId: liveSessionQuestions.sessionId,
            seconds:   sql<number>`COALESCE(SUM(${liveSessionQuestions.durationSeconds}), 0)::int`,
          })
          .from(liveSessionQuestions)
          .where(and(
            eq(liveSessionQuestions.organizationId, orgId),
            inArray(liveSessionQuestions.sessionId, sessionIds),
          ))
          .groupBy(liveSessionQuestions.sessionId)
      : [];

    let longestSession: LiveHighlight = null;
    let shortestSession: LiveHighlight = null;
    for (const d of durRows) {
      const title = titleById.get(d.sessionId) ?? "—";
      if (longestSession === null || d.seconds > longestSession.value) {
        longestSession = { name: title, value: d.seconds };
      }
      if (shortestSession === null || d.seconds < shortestSession.value) {
        shortestSession = { name: title, value: d.seconds };
      }
    }

    // ── Ажилтны деривациуд ──────────────────────────────────────
    const roundedEmployees: LiveLeaderRow[] = employeeRows.map((r) => ({
      userId:         r.userId,
      name:           r.name,
      avgScore:       roundOne(r.avgScore),
      avgPerQuestion: roundOne(r.avgPerQuestion),
      bestScore:      r.bestScore,
      sessionCount:   r.sessionCount,
    }));

    // Хамгийн өндөр НИЙТ дундаж оноо — зөвхөн ≥2 уралдаанд оролцсоноос (outlier-ыг хасах)
    const eligibleAvg = roundedEmployees
      .filter((e) => e.sessionCount >= 2 && e.avgScore !== null)
      .sort((a, b) => (b.avgScore ?? 0) - (a.avgScore ?? 0));
    const topAvgEmployee: LiveHighlight = eligibleAvg.length > 0
      ? { name: eligibleAvg[0].name, value: eligibleAvg[0].avgScore ?? 0, sub: `${eligibleAvg[0].sessionCount} уралдаан` }
      : null;

    // Хамгийн өндөр 1 АСУУЛТЫН дундаж оноо — уралдааны уртаас хамааралгүй шударга харьцуулалт (≥2 уралдаан)
    const eligiblePerQ = roundedEmployees
      .filter((e) => e.sessionCount >= 2 && e.avgPerQuestion !== null)
      .sort((a, b) => (b.avgPerQuestion ?? 0) - (a.avgPerQuestion ?? 0));
    const topAvgPerQEmployee: LiveHighlight = eligiblePerQ.length > 0
      ? { name: eligiblePerQ[0].name, value: eligiblePerQ[0].avgPerQuestion ?? 0, sub: `${eligiblePerQ[0].sessionCount} уралдаан` }
      : null;

    const mostActive = [...roundedEmployees].sort((a, b) => b.sessionCount - a.sessionCount)[0];
    const mostActiveEmployee: LiveHighlight = mostActive
      ? { name: mostActive.name, value: mostActive.sessionCount }
      : null;

    const topByAvg = [...roundedEmployees]
      .filter((e) => e.avgScore !== null)
      .sort((a, b) => (b.avgScore ?? 0) - (a.avgScore ?? 0))
      .slice(0, 5);
    const topByPerQ = [...roundedEmployees]
      .filter((e) => e.avgPerQuestion !== null)
      .sort((a, b) => (b.avgPerQuestion ?? 0) - (a.avgPerQuestion ?? 0))
      .slice(0, 5);
    const topByBest = [...roundedEmployees]
      .sort((a, b) => b.bestScore - a.bestScore)
      .slice(0, 5);

    const topSingleScore: LiveHighlight = topSingleRow
      ? { name: topSingleRow.name, value: topSingleRow.score, sub: topSingleRow.quizTitle }
      : null;

    const sessions = summaryRow?.sessions ?? 0;
    const participations = summaryRow?.participations ?? 0;
    const avgCorrectPct = correctRow && correctRow.total > 0
      ? Math.round((correctRow.correct / correctRow.total) * 1000) / 10
      : null;

    return {
      ok: true,
      data: {
        scope,
        totalSessions:             sessions,
        uniqueParticipants:        summaryRow?.uniqueUsers ?? 0,
        avgParticipantsPerSession: sessions > 0 ? Math.round((participations / sessions) * 10) / 10 : null,
        avgCorrectPct,
        topAvgEmployee,
        topAvgPerQEmployee,
        topSingleScore,
        mostActiveEmployee,
        longestSession,
        shortestSession,
        sessions: sessionRows.map((r) => ({
          sessionId:        r.sessionId,
          quizTitle:        r.quizTitle,
          startedAt:        r.startedAt,
          participantCount: r.participantCount,
          avgScore:         roundOne(r.avgScore),
          maxScore:         r.maxScore,
        })),
        employees: roundedEmployees,
        topByAvg,
        topByPerQ,
        topByBest,
        categories: categoryRows.map((r) => ({
          category: r.category,
          correct:  r.correct,
          total:    r.total,
          accuracy: r.total > 0 ? Math.round((r.correct / r.total) * 100) : 0,
        })),
        trendMonthly: trendMonthlyRows.filter((r) => r.label).map((r) => ({ label: r.label, count: r.cnt })),
        trendDaily:   trendDailyRows.filter((r) => r.label).map((r) => ({ label: r.label, count: r.cnt })),
      },
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "Уралдааны тайлан авахад алдаа гарлаа." };
  }
}

// ════════════════════════════════════════════════════════════════
// Mode-based тайлан (standard | compliance | practice) — нэг ерөнхий action
// ════════════════════════════════════════════════════════════════

export type QuizModeReportMode = "standard" | "compliance" | "practice";

export type QuizModeMetrics = {
  totalQuizzes: number;
  attempts:     number;
  takers:       number;       // distinct users
  passedCount:  number;
  failedCount:  number;
  avgScorePct:  number | null;
};

export type QuizModeReportData = {
  scope:      "org" | "unit" | "self";
  mode:       QuizModeReportMode;
  metrics:    QuizModeMetrics;
  byQuiz:     QuizStandardQuizRow[];
  byEmployee: QuizStandardEmployeeRow[];
  categories: QuizCategoryRow[];
};

function emptyModeReport(scope: "org" | "unit" | "self", mode: QuizModeReportMode): QuizModeReportData {
  return {
    scope,
    mode,
    metrics:    { totalQuizzes: 0, attempts: 0, takers: 0, passedCount: 0, failedCount: 0, avgScorePct: null },
    byQuiz:     [],
    byEmployee: [],
    categories: [],
  };
}

export async function getQuizModeReport(
  mode: QuizModeReportMode,
  filters?: { startDate?: string; endDate?: string },
): Promise<ActionResult<QuizModeReportData>> {
  try {
    const { orgId, scope, scopeUserIds } = await resolveReportScope();
    if (scopeUserIds !== null && scopeUserIds.length === 0) {
      return { ok: true, data: emptyModeReport(scope, mode) };
    }

    const stdUserCond = scopeUserIds ? inArray(quizAttempts.userId, scopeUserIds) : undefined;

    const sd = filters?.startDate;
    const ed = filters?.endDate;
    const dateConds = [
      sd ? sql`${quizAttempts.submittedAt}::date >= ${sd}::date` : undefined,
      ed ? sql`${quizAttempts.submittedAt}::date <= ${ed}::date` : undefined,
    ].filter(Boolean);

    const base = and(
      eq(quizAttempts.organizationId, orgId),
      eq(quizzes.mode, mode),
      inArray(quizAttempts.status, ["submitted", "expired"]),
      stdUserCond,
      ...dateConds,
    );

    const empAlias = alias(users, "emp");

    const [metricsRow, byQuizRows, byEmployeeRows, categoryRows] = await Promise.all([
      db
        .select({
          attempts:     sql<number>`COUNT(*)::int`,
          takers:       sql<number>`COUNT(DISTINCT ${quizAttempts.userId})::int`,
          passed:       sql<number>`COUNT(*) FILTER (WHERE ${quizAttempts.passed})::int`,
          avgPct:       sql<number | null>`ROUND(AVG(${quizAttempts.percentage}), 1)`,
          distinctQuiz: sql<number>`COUNT(DISTINCT ${quizAttempts.quizId})::int`,
        })
        .from(quizAttempts)
        .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
        .where(base)
        .then((r) => r[0]),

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
        .where(base)
        .groupBy(quizAttempts.quizId, quizzes.title)
        .orderBy(sql`COUNT(*) DESC`),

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
        .where(base)
        .groupBy(quizAttempts.userId, empAlias.lastName, empAlias.firstName)
        .orderBy(sql`AVG(${quizAttempts.percentage}) DESC NULLS LAST`),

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
        .where(base)
        .groupBy(quizCategories.name)
        .orderBy(sql`COUNT(*) DESC`),
    ]);

    const attempts = metricsRow?.attempts ?? 0;
    const passed   = metricsRow?.passed ?? 0;

    return {
      ok: true,
      data: {
        scope,
        mode,
        metrics: {
          totalQuizzes: metricsRow?.distinctQuiz ?? 0,
          attempts,
          takers:       metricsRow?.takers ?? 0,
          passedCount:  passed,
          failedCount:  Math.max(0, attempts - passed),
          avgScorePct:  roundOne(metricsRow?.avgPct),
        },
        byQuiz: byQuizRows.map((r) => ({
          quizId:       r.quizId,
          title:        r.title,
          takerCount:   r.takerCount,
          attemptCount: r.attemptCount,
          passedCount:  r.passedCount,
          avgScorePct:  roundOne(r.avgPct),
        })),
        byEmployee: byEmployeeRows.map((r) => ({
          userId:       r.userId,
          lastName:     r.lastName,
          firstName:    r.firstName,
          quizCount:    r.quizCount,
          attemptCount: r.attemptCount,
          passedCount:  r.passedCount,
          avgScorePct:  roundOne(r.avgPct),
        })),
        categories: categoryRows.map((r) => ({
          category: r.category,
          correct:  r.correct,
          total:    r.total,
          accuracy: r.total > 0 ? Math.round((r.correct / r.total) * 100) : 0,
        })),
      },
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "Тайлан авахад алдаа гарлаа." };
  }
}

// ════════════════════════════════════════════════════════════════
// Уралдааны session-ий дэлгэрэнгүй (зохион байгуулагчийн харагдац)
// Зөвхөн quiz:manage — session-ий БҮРЭН leaderboard + асуулт тус бүрийн задаргаа.
// Тайлангийн scope-оос ХАМААРАЛГҮЙ (session нь бодит event; бүрэн контекст).
// ════════════════════════════════════════════════════════════════

export type LiveSessionQuestionStat = {
  questionIndex:     number;
  questionText:      string;
  categoryName:      string;
  difficulty:        string;
  correctAnswerText: string | null;
  correctCount:      number;    // зөв хариулсан оролцогчийн тоо
  answeredCount:     number;    // хариулсан (зөв+буруу) тоо
  avgScore:          number | null;
};

export type LiveSessionDetail = {
  sessionId:        string;
  quizTitle:        string;
  startedAt:        Date | null;
  participantCount: number;
  leaderboard:      LeaderboardEntry[];
  questions:        LiveSessionQuestionStat[];
};

export async function getLiveSessionDetail(
  sessionId: string,
): Promise<ActionResult<LiveSessionDetail>> {
  try {
    await requirePermission("quiz:manage");
    const orgId = await getSessionOrgId();

    // Cross-tenant guard + толгой мэдээлэл (session нь энэ org-д харьяалагдах ёстой)
    const [head] = await db
      .select({
        quizTitle: quizzes.title,
        startedAt: liveSessions.startedAt,
      })
      .from(liveSessions)
      .innerJoin(quizzes, eq(liveSessions.quizId, quizzes.id))
      .where(and(eq(liveSessions.id, sessionId), eq(liveSessions.organizationId, orgId)))
      .limit(1);
    if (!head) return { ok: false, error: "Сесс олдсонгүй." };

    // Session-д хамаарах бүх зүйл (нэг session — N+1-гүй, хязгаарлагдмал багц)
    const [sQs, participantRow, answerAgg, leaderboard] = await Promise.all([
      db
        .select({
          questionId:   liveSessionQuestions.questionId,
          text:         quizQuestions.text,
          difficulty:   quizQuestions.difficulty,
          categoryName: quizCategories.name,
        })
        .from(liveSessionQuestions)
        .innerJoin(quizQuestions, eq(liveSessionQuestions.questionId, quizQuestions.id))
        .innerJoin(quizCategories, eq(quizQuestions.categoryId, quizCategories.id))
        .where(and(
          eq(liveSessionQuestions.sessionId, sessionId),
          eq(liveSessionQuestions.organizationId, orgId),
        ))
        .orderBy(asc(liveSessionQuestions.sortOrder)),
      db
        .select({ cnt: sql<number>`COUNT(*)::int` })
        .from(liveParticipants)
        .where(eq(liveParticipants.sessionId, sessionId))
        .then((r) => r[0]),
      db
        .select({
          questionId:    liveAnswers.questionId,
          correctCount:  sql<number>`COUNT(*) FILTER (WHERE ${liveAnswers.isCorrect})::int`,
          answeredCount: sql<number>`COUNT(*)::int`,
          avgScore:      sql<number | null>`ROUND(AVG(${liveAnswers.score}), 1)`,
        })
        .from(liveAnswers)
        .where(eq(liveAnswers.sessionId, sessionId))
        .groupBy(liveAnswers.questionId),
      getLeaderboard(sessionId, 1000),
    ]);

    // Зөв хариултын текст (session-ий асуултуудад)
    const questionIds = sQs.map((q) => q.questionId);
    const correctRows = questionIds.length
      ? await db
          .select({ questionId: quizAnswers.questionId, text: quizAnswers.text })
          .from(quizAnswers)
          .where(and(inArray(quizAnswers.questionId, questionIds), eq(quizAnswers.isCorrect, true)))
      : [];
    const correctMap = new Map(correctRows.map((r) => [r.questionId, r.text]));
    const aggMap     = new Map(answerAgg.map((r) => [r.questionId, r]));

    const questions: LiveSessionQuestionStat[] = sQs.map((q, i) => {
      const agg = aggMap.get(q.questionId);
      return {
        questionIndex:     i,
        questionText:      q.text,
        categoryName:      q.categoryName,
        difficulty:        q.difficulty,
        correctAnswerText: correctMap.get(q.questionId) ?? null,
        correctCount:      agg?.correctCount ?? 0,
        answeredCount:     agg?.answeredCount ?? 0,
        avgScore:          roundOne(agg?.avgScore ?? null),
      };
    });

    return {
      ok: true,
      data: {
        sessionId,
        quizTitle:        head.quizTitle,
        startedAt:        head.startedAt,
        participantCount: participantRow?.cnt ?? 0,
        leaderboard,
        questions,
      },
    };
  } catch (err) {
    if (err instanceof AuthError) {
      return {
        ok: false,
        error: err.code === "UNAUTHENTICATED" ? "Нэвтрэх шаардлагатай." : "Хандах эрхгүй.",
      };
    }
    return { ok: false, error: "Уралдааны дэлгэрэнгүй авахад алдаа гарлаа." };
  }
}
