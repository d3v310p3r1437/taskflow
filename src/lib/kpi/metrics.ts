/**
 * Server-only KPI metric computation.
 *
 * Гол зарчим: getEvaluationReferences-ийн эх сурвалж бүрийн тооцооллыг ЭНД
 * нэг удаа бичиж, үнэлгээний лавлагаа БОЛОН KPI хоёул эндээс уншина
 * (дахин тооцоо бичихгүй — нэг эх сурвалж).
 *
 * per-source stat helper бүр getEvaluationReferences-т байсан ЯГ адил
 * query/rounding-г буцаана → үнэлгээний лавлагааны утга өөрчлөгдөхгүй.
 */
import { db } from "@/db";
import { tasks } from "@/db/schema/tasks";
import { meetingAssignmentTargets } from "@/db/schema/meetings";
import { serviceRequests } from "@/db/schema/service-requests";
import { quizAttempts, quizzes } from "@/db/schema/quiz";
import { scheduleEntries, shiftTypes } from "@/db/schema/shift-types";
import { eq, and, sql, inArray } from "drizzle-orm";
import type { AutoMetric } from "./metric-defs";

export type MetricCtx = {
  orgId: string;
  userId: string;
  employeeId: string | null; // employeeProfiles.id — хуваарь энүүгээр холбогдоно (профайлгүй бол null)
  periodStart: string;
  periodEnd: string;
};

const round1 = (n: number) => Math.round(n * 10) / 10;

// ── Source stat helpers (нэг эх сурвалж) ──────────────────────

export type TaskStats = {
  closedCount: number;         // closed_at IN period (бодит ажил) — лавлагаанд
  avgStarRating: number | null;
  cohortTotal: number;         // created_at IN period, цуцлагдсанг хасаад
  cohortClosed: number;        // created_at IN period, status=closed
};

export async function getTaskStats(ctx: MetricCtx): Promise<TaskStats> {
  const { orgId, userId, periodStart, periodEnd } = ctx;
  const [r] = await db
    .select({
      closedByTs: sql<number>`COUNT(*) FILTER (WHERE ${tasks.status} = 'closed' AND ${tasks.closedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      avgStar:    sql<number | null>`AVG(${tasks.starRating}) FILTER (WHERE ${tasks.status} = 'closed' AND ${tasks.closedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)`,
      cohortTotal: sql<number>`COUNT(*) FILTER (WHERE ${tasks.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date AND ${tasks.status} <> 'cancelled')::int`,
      cohortClosed: sql<number>`COUNT(*) FILTER (WHERE ${tasks.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date AND ${tasks.status} = 'closed')::int`,
    })
    .from(tasks)
    .where(and(eq(tasks.organizationId, orgId), eq(tasks.assignedTo, userId)));

  return {
    closedCount:   r?.closedByTs ?? 0,
    avgStarRating: r?.avgStar != null ? round1(r.avgStar) : null,
    cohortTotal:   r?.cohortTotal ?? 0,
    cohortClosed:  r?.cohortClosed ?? 0,
  };
}

export type MeetingStats = {
  evaluatedCount: number;
  avgScore: number | null;
};

export async function getMeetingStats(ctx: MetricCtx): Promise<MeetingStats> {
  const { orgId, userId, periodStart, periodEnd } = ctx;
  const [r] = await db
    .select({
      evaluatedCount: sql<number>`COUNT(*)::int`,
      avgScore:       sql<number | null>`AVG(${meetingAssignmentTargets.score})`,
    })
    .from(meetingAssignmentTargets)
    .where(
      and(
        eq(meetingAssignmentTargets.organizationId, orgId),
        eq(meetingAssignmentTargets.assigneeUserId, userId),
        eq(meetingAssignmentTargets.status, "evaluated"),
        sql`${meetingAssignmentTargets.evaluatedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date`,
      ),
    );

  return {
    evaluatedCount: r?.evaluatedCount ?? 0,
    avgScore:       r?.avgScore != null ? round1(r.avgScore) : null,
  };
}

export type ScheduleStats = {
  workDayCount: number;
  totalWorkHours: number;
};

export async function getScheduleStats(ctx: MetricCtx): Promise<ScheduleStats> {
  const { orgId, employeeId, periodStart, periodEnd } = ctx;
  if (!employeeId) return { workDayCount: 0, totalWorkHours: 0 };
  const [r] = await db
    .select({
      workDayCount:   sql<number>`COUNT(*)::int`,
      totalWorkHours: sql<number>`COALESCE(SUM(${shiftTypes.workHours}), 0)`,
    })
    .from(scheduleEntries)
    .leftJoin(shiftTypes, eq(scheduleEntries.shiftTypeId, shiftTypes.id))
    .where(
      and(
        eq(scheduleEntries.organizationId, orgId),
        eq(scheduleEntries.employeeId, employeeId),
        eq(scheduleEntries.isDayOff, false),
        sql`${scheduleEntries.workDate} BETWEEN ${periodStart}::date AND ${periodEnd}::date`,
      ),
    );

  return {
    workDayCount:   r?.workDayCount ?? 0,
    totalWorkHours: r?.totalWorkHours ?? 0,
  };
}

export type ServiceRequestStats = {
  completedCount: number;
  rejectedCount: number;
  receivedCount: number;
  inProgressCount: number;
  completionRate: number | null;
};

export async function getServiceRequestStats(ctx: MetricCtx): Promise<ServiceRequestStats> {
  const { orgId, userId, periodStart, periodEnd } = ctx;
  const [r] = await db
    .select({
      completedByTs:   sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.completedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      rejectedByTs:    sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'rejected'  AND ${serviceRequests.rejectedAt}::date  BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      receivedCohort:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      completedCohort: sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      rejectedCohort:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'rejected'  AND ${serviceRequests.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      pendingCohort:   sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} IN ('new', 'in_progress') AND ${serviceRequests.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
    })
    .from(serviceRequests)
    .where(
      and(
        eq(serviceRequests.organizationId, orgId),
        eq(serviceRequests.assigneeId, userId),
      ),
    );

  const received = r?.receivedCohort ?? 0;
  const cohortDivisor = received - (r?.rejectedCohort ?? 0);
  const completionRate = cohortDivisor > 0
    ? Math.round(((r?.completedCohort ?? 0) / cohortDivisor) * 1000) / 10
    : null;

  return {
    completedCount:  r?.completedByTs ?? 0,
    rejectedCount:   r?.rejectedByTs ?? 0,
    receivedCount:   received,
    inProgressCount: r?.pendingCohort ?? 0,
    completionRate,
  };
}

export type QuizStats = {
  quizCount: number;
  passedCount: number;
  avgScorePct: number | null;
};

export async function getQuizStats(ctx: MetricCtx): Promise<QuizStats> {
  const { orgId, userId, periodStart, periodEnd } = ctx;
  const rows = await db
    .select({
      bestPct: sql<number>`MAX(${quizAttempts.percentage})::int`,
      passed:  sql<boolean>`bool_or(${quizAttempts.passed})`,
    })
    .from(quizAttempts)
    .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
    .where(
      and(
        eq(quizAttempts.organizationId, orgId),
        eq(quizAttempts.userId, userId),
        eq(quizzes.mode, "standard"),
        inArray(quizAttempts.status, ["submitted", "expired"]),
        sql`${quizAttempts.submittedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date`,
      ),
    )
    .groupBy(quizAttempts.quizId);

  const quizCount = rows.length;
  const passedCount = rows.filter((r) => r.passed).length;
  const avgScorePct = quizCount > 0
    ? round1(rows.reduce((s, r) => s + r.bestPct, 0) / quizCount)
    : null;

  return { quizCount, passedCount, avgScorePct };
}

// ── Metric registry: AutoMetric → compute actual ──────────────
// Биелэлт% нь дуудагч талд target-тэй харьцуулж бодогдоно.
// Энд зөвхөн "бодит утга" (actual)-ыг эх сурвалжаас гаргана.
type MetricCompute = (ctx: MetricCtx) => Promise<number | null>;

const METRIC_REGISTRY: Record<AutoMetric, MetricCompute> = {
  task_completion: async (ctx) => {
    const s = await getTaskStats(ctx);
    return s.cohortTotal > 0 ? round1((s.cohortClosed / s.cohortTotal) * 100) : null;
  },
  task_count: async (ctx) => (await getTaskStats(ctx)).closedCount,
  meeting_score: async (ctx) => (await getMeetingStats(ctx)).avgScore,
  request_completed: async (ctx) => (await getServiceRequestStats(ctx)).completedCount,
  request_rate: async (ctx) => (await getServiceRequestStats(ctx)).completionRate,
  quiz_avg: async (ctx) => (await getQuizStats(ctx)).avgScorePct,
  attendance: async (ctx) => (await getScheduleStats(ctx)).workDayCount,
};

/** Автомат метрикийн бодит утгыг эх сурвалжаас тооцно. Тодорхойгүй метрик → null. */
export async function computeAutoMetric(
  metric: string,
  ctx: MetricCtx,
): Promise<number | null> {
  const fn = METRIC_REGISTRY[metric as AutoMetric];
  if (!fn) return null;
  return fn(ctx);
}
