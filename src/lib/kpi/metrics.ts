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
import { liveMeetingTarget } from "@/lib/meetings/live";
import { serviceRequests } from "@/db/schema/service-requests";
import { quizAttempts, quizzes } from "@/db/schema/quiz";
import { scheduleEntries, shiftTypes } from "@/db/schema/shift-types";
import { eq, and, sql, inArray } from "drizzle-orm";
import { isModuleEnabled } from "@/lib/modules/state";
import { loadAttendance } from "@/lib/attendance/load";
import { attendancePunches } from "@/db/schema/attendance";
import { ubDateOf } from "@/lib/utils/tz";
import { log } from "@/lib/log";
import { countAttendedDays } from "@/lib/attendance/kpi";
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
        liveMeetingTarget, // MEET-004: soft-deleted meetings do not count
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

// ── Batch source stats (олон хэрэглэгч, N+1 сэргийлэх) ─────────
// Single helper бүрийн ЯГ ижил query/rounding-г GROUP BY-аар давтана.
// ЧУХАЛ: GROUP BY мөр байхгүй хэрэглэгч Map-д ОРОХГҮЙ → дуудагч тал
// "null эсвэл 0"-г single helper-тэй ижил байдлаар нөхнө (доорх resolver).

export async function getTaskStatsBatch(
  orgId: string, userIds: string[], periodStart: string, periodEnd: string,
): Promise<Map<string, TaskStats>> {
  const map = new Map<string, TaskStats>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({
      userId:       tasks.assignedTo,
      closedByTs:   sql<number>`COUNT(*) FILTER (WHERE ${tasks.status} = 'closed' AND ${tasks.closedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      avgStar:      sql<number | null>`AVG(${tasks.starRating}) FILTER (WHERE ${tasks.status} = 'closed' AND ${tasks.closedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)`,
      cohortTotal:  sql<number>`COUNT(*) FILTER (WHERE ${tasks.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date AND ${tasks.status} <> 'cancelled')::int`,
      cohortClosed: sql<number>`COUNT(*) FILTER (WHERE ${tasks.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date AND ${tasks.status} = 'closed')::int`,
    })
    .from(tasks)
    .where(and(eq(tasks.organizationId, orgId), inArray(tasks.assignedTo, userIds)))
    .groupBy(tasks.assignedTo);
  for (const r of rows) {
    if (!r.userId) continue;
    map.set(r.userId, {
      closedCount:   r.closedByTs ?? 0,
      avgStarRating: r.avgStar != null ? round1(r.avgStar) : null,
      cohortTotal:   r.cohortTotal ?? 0,
      cohortClosed:  r.cohortClosed ?? 0,
    });
  }
  return map;
}

export async function getMeetingStatsBatch(
  orgId: string, userIds: string[], periodStart: string, periodEnd: string,
): Promise<Map<string, MeetingStats>> {
  const map = new Map<string, MeetingStats>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({
      userId:         meetingAssignmentTargets.assigneeUserId,
      evaluatedCount: sql<number>`COUNT(*)::int`,
      avgScore:       sql<number | null>`AVG(${meetingAssignmentTargets.score})`,
    })
    .from(meetingAssignmentTargets)
    .where(
      and(
        eq(meetingAssignmentTargets.organizationId, orgId),
        inArray(meetingAssignmentTargets.assigneeUserId, userIds),
        eq(meetingAssignmentTargets.status, "evaluated"),
        liveMeetingTarget, // MEET-004: soft-deleted meetings do not count
        sql`${meetingAssignmentTargets.evaluatedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date`,
      ),
    )
    .groupBy(meetingAssignmentTargets.assigneeUserId);
  for (const r of rows) {
    if (!r.userId) continue;
    map.set(r.userId, {
      evaluatedCount: r.evaluatedCount ?? 0,
      avgScore:       r.avgScore != null ? round1(r.avgScore) : null,
    });
  }
  return map;
}

export async function getServiceRequestStatsBatch(
  orgId: string, userIds: string[], periodStart: string, periodEnd: string,
): Promise<Map<string, ServiceRequestStats>> {
  const map = new Map<string, ServiceRequestStats>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({
      userId:          serviceRequests.assigneeId,
      completedByTs:   sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.completedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      rejectedByTs:    sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'rejected'  AND ${serviceRequests.rejectedAt}::date  BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      receivedCohort:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      completedCohort: sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      rejectedCohort:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'rejected'  AND ${serviceRequests.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
      pendingCohort:   sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} IN ('new', 'in_progress') AND ${serviceRequests.createdAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
    })
    .from(serviceRequests)
    .where(and(eq(serviceRequests.organizationId, orgId), inArray(serviceRequests.assigneeId, userIds)))
    .groupBy(serviceRequests.assigneeId);
  for (const r of rows) {
    if (!r.userId) continue;
    const received = r.receivedCohort ?? 0;
    const cohortDivisor = received - (r.rejectedCohort ?? 0);
    const completionRate = cohortDivisor > 0
      ? Math.round(((r.completedCohort ?? 0) / cohortDivisor) * 1000) / 10
      : null;
    map.set(r.userId, {
      completedCount:  r.completedByTs ?? 0,
      rejectedCount:   r.rejectedByTs ?? 0,
      receivedCount:   received,
      inProgressCount: r.pendingCohort ?? 0,
      completionRate,
    });
  }
  return map;
}

export async function getQuizStatsBatch(
  orgId: string, userIds: string[], periodStart: string, periodEnd: string,
): Promise<Map<string, QuizStats>> {
  const map = new Map<string, QuizStats>();
  if (userIds.length === 0) return map;
  const rows = await db
    .select({
      userId:  quizAttempts.userId,
      quizId:  quizAttempts.quizId,
      bestPct: sql<number>`MAX(${quizAttempts.percentage})::int`,
      passed:  sql<boolean>`bool_or(${quizAttempts.passed})`,
    })
    .from(quizAttempts)
    .innerJoin(quizzes, eq(quizAttempts.quizId, quizzes.id))
    .where(
      and(
        eq(quizAttempts.organizationId, orgId),
        inArray(quizAttempts.userId, userIds),
        eq(quizzes.mode, "standard"),
        inArray(quizAttempts.status, ["submitted", "expired"]),
        sql`${quizAttempts.submittedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date`,
      ),
    )
    .groupBy(quizAttempts.userId, quizAttempts.quizId);

  // Хэрэглэгч бүрд quiz-ийн best-үүдийг цуглуулаад single getQuizStats-тэй ижил дундажлана.
  const byUser = new Map<string, { bestPct: number; passed: boolean }[]>();
  for (const r of rows) {
    if (!r.userId) continue;
    const arr = byUser.get(r.userId) ?? [];
    arr.push({ bestPct: r.bestPct, passed: r.passed });
    byUser.set(r.userId, arr);
  }
  for (const [userId, arr] of byUser) {
    const quizCount = arr.length;
    const passedCount = arr.filter((x) => x.passed).length;
    const avgScorePct = quizCount > 0
      ? round1(arr.reduce((s, x) => s + x.bestPct, 0) / quizCount)
      : null;
    map.set(userId, { quizCount, passedCount, avgScorePct });
  }
  return map;
}

/** UB date of the org's earliest real punch (R11 attendance start), or null when the org has none. */
export async function getAttendanceStartDate(orgId: string): Promise<string | null> {
  const [row] = await db.select({ first: sql<Date | null>`min(${attendancePunches.punchedAt})` })
    .from(attendancePunches).where(eq(attendancePunches.organizationId, orgId));
  return row?.first ? ubDateOf(row.first) : null;
}

/**
 * MP-01: number of real attended work days (loader result) per user. Returns null — the caller keeps the
 * schedule count — when the module is off, when the org has no punches yet, when the period starts before
 * the org's attendance start date (R11: history before go-live must not drop to 0), or when the loader
 * rejects the range (logged; one bad period must not break the whole resolver).
 */
export async function getRealAttendanceCounts(
  orgId: string, userIds: string[], periodStart: string, periodEnd: string,
): Promise<Map<string, number> | null> {
  try {
    if (!(await isModuleEnabled(orgId, "attendance"))) return null;
    const start = await getAttendanceStartDate(orgId);
    if (!start || periodStart < start) return null;
    const days = userIds.length > 0 ? await loadAttendance(orgId, userIds, periodStart, periodEnd) : new Map();
    return new Map(userIds.map((u) => [u, countAttendedDays(days.get(u) ?? [])]));
  } catch (err) {
    log.error("kpi_attendance_metric_failed", { orgId, periodStart, periodEnd }, err);
    return null;
  }
}

export async function getScheduleStatsBatch(
  orgId: string, employeeIds: string[], periodStart: string, periodEnd: string,
): Promise<Map<string, ScheduleStats>> {
  const map = new Map<string, ScheduleStats>();
  if (employeeIds.length === 0) return map;
  const rows = await db
    .select({
      employeeId:     scheduleEntries.employeeId,
      workDayCount:   sql<number>`COUNT(*)::int`,
      totalWorkHours: sql<number>`COALESCE(SUM(${shiftTypes.workHours}), 0)`,
    })
    .from(scheduleEntries)
    .leftJoin(shiftTypes, eq(scheduleEntries.shiftTypeId, shiftTypes.id))
    .where(
      and(
        eq(scheduleEntries.organizationId, orgId),
        inArray(scheduleEntries.employeeId, employeeIds),
        eq(scheduleEntries.isDayOff, false),
        sql`${scheduleEntries.workDate} BETWEEN ${periodStart}::date AND ${periodEnd}::date`,
      ),
    )
    .groupBy(scheduleEntries.employeeId);
  for (const r of rows) {
    if (!r.employeeId) continue;
    map.set(r.employeeId, {
      workDayCount:   r.workDayCount ?? 0,
      totalWorkHours: r.totalWorkHours ?? 0,
    });
  }
  return map;
}

// ── Batch metric resolver ─────────────────────────────────────
// Query тоо = хэрэгтэй эх сурвалжийн тоо (≤5), хэрэглэгчийн тооноос ХАМААРАХГҮЙ.
// Undefined map-entry → single METRIC_REGISTRY-тэй ЯГ ижил утга (count→0, %→null).
export type UsersMetricCtx = {
  orgId: string;
  userIds: string[];
  employeeIdByUser: Map<string, string | null>; // хуваарь employeeId-аар холбогдоно
  periodStart: string;
  periodEnd: string;
};

export async function buildUsersMetricResolver(
  ctx: UsersMetricCtx,
  neededMetrics: Set<AutoMetric>,
): Promise<(userId: string, metric: string) => number | null> {
  const { orgId, userIds, employeeIdByUser, periodStart, periodEnd } = ctx;

  const needTask    = neededMetrics.has("task_completion") || neededMetrics.has("task_count");
  const needMeeting = neededMetrics.has("meeting_score");
  const needReq     = neededMetrics.has("request_completed") || neededMetrics.has("request_rate");
  const needQuiz    = neededMetrics.has("quiz_avg");
  const needSched   = neededMetrics.has("attendance");

  const employeeIds = needSched
    ? [...new Set([...employeeIdByUser.values()].filter((x): x is string => x != null))]
    : [];

  const [taskMap, meetingMap, reqMap, quizMap, schedMap, realAttMap] = await Promise.all([
    needTask    ? getTaskStatsBatch(orgId, userIds, periodStart, periodEnd)            : Promise.resolve(new Map<string, TaskStats>()),
    needMeeting ? getMeetingStatsBatch(orgId, userIds, periodStart, periodEnd)         : Promise.resolve(new Map<string, MeetingStats>()),
    needReq     ? getServiceRequestStatsBatch(orgId, userIds, periodStart, periodEnd)  : Promise.resolve(new Map<string, ServiceRequestStats>()),
    needQuiz    ? getQuizStatsBatch(orgId, userIds, periodStart, periodEnd)            : Promise.resolve(new Map<string, QuizStats>()),
    needSched   ? getScheduleStatsBatch(orgId, employeeIds, periodStart, periodEnd)    : Promise.resolve(new Map<string, ScheduleStats>()),
    needSched   ? getRealAttendanceCounts(orgId, userIds, periodStart, periodEnd)          : Promise.resolve(null),
  ]);

  return (userId, metric) => {
    switch (metric) {
      case "task_completion": {
        const s = taskMap.get(userId);
        return s && s.cohortTotal > 0 ? round1((s.cohortClosed / s.cohortTotal) * 100) : null;
      }
      case "task_count":        return taskMap.get(userId)?.closedCount ?? 0;
      case "meeting_score":     return meetingMap.get(userId)?.avgScore ?? null;
      case "request_completed": return reqMap.get(userId)?.completedCount ?? 0;
      case "request_rate":      return reqMap.get(userId)?.completionRate ?? null;
      case "quiz_avg":          return quizMap.get(userId)?.avgScorePct ?? null;
      case "attendance": {
        if (realAttMap) return realAttMap.get(userId) ?? 0; // module on: real attended days
        const empId = employeeIdByUser.get(userId) ?? null;
        return empId ? (schedMap.get(empId)?.workDayCount ?? 0) : null; // KPI-004: no profile → no data
      }
      default: return null;
    }
  };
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
  attendance: async (ctx) => {
    const real = await getRealAttendanceCounts(ctx.orgId, [ctx.userId], ctx.periodStart, ctx.periodEnd);
    if (real) return real.get(ctx.userId) ?? 0;
    return ctx.employeeId ? (await getScheduleStats(ctx)).workDayCount : null;
  },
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
