"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { performanceEvaluations } from "@/db/schema/performance-evaluations";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { userOrgUnits, users } from "@/db/schema/users";
import { orgUnits, positions } from "@/db/schema/organizations";
import { tasks } from "@/db/schema/tasks";
import { meetingAssignmentTargets } from "@/db/schema/meetings";
import { serviceRequests } from "@/db/schema/service-requests";
import { quizAttempts, quizzes } from "@/db/schema/quiz";
import { scheduleEntries, shiftTypes } from "@/db/schema/shift-types";
import {
  requireSession,
  requireAnyPermission,
  getSessionOrgId,
  getMyPermissions,
  AuthError,
  getUnitScopeIds,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { zodFieldErrors, type ActionResult } from "./types";
import { writeAuditLog } from "@/lib/audit";
import {
  initiateEvaluationSchema,
  selfEvaluationSchema,
  finalizeEvaluationSchema,
} from "@/lib/validators/performance-evaluations";
import { getPeriodLabel } from "@/lib/utils/period";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

const EVAL_PERMS = ["evaluation:manage", "evaluation:manage:unit"] as const;

const SCORE_BUCKETS = [
  { label: "0–59",   min: 0,  max: 59  },
  { label: "60–69",  min: 60, max: 69  },
  { label: "70–79",  min: 70, max: 79  },
  { label: "80–89",  min: 80, max: 89  },
  { label: "90–100", min: 90, max: 100 },
] as const;

// ── Public types ──────────────────────────────────────────────────

export type EmployeeOption = {
  id: string;
  userId: string;
  lastName: string;
  firstName: string;
};

export type EvaluationListItem = {
  id: string;
  employeeId: string;
  employeeLastName: string;
  employeeFirstName: string;
  periodType: string;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  status: string;
  initiatedByLastName: string;
  initiatedByFirstName: string;
  createdAt: Date;
};

export type EvaluationReferences = {
  tasks: {
    closedCount: number;
    avgStarRating: number | null;
  };
  meetingTargets: {
    evaluatedCount: number;
    avgScore: number | null;
  };
  schedule: {
    workDayCount: number;
    totalWorkHours: number;
  };
  serviceRequests: {
    // Timestamp-based (actual work done in period)
    completedCount:  number;   // completed_at IN period
    rejectedCount:   number;   // rejected_at IN period
    // Cohort-based (requests received in period)
    receivedCount:   number;   // created_at IN period
    inProgressCount: number;   // created_at IN period, still pending
    completionRate:  number | null; // cohort: completed_cohort / (received - rejected_cohort)
  };
  quiz: {
    // Standard tests only (mode="standard"). submitted_at IN period.
    // Best % per quiz (2 attempts → MAX), then averaged across quizzes.
    quizCount:    number;        // distinct standard quizzes taken in period
    passedCount:  number;        // quizzes with any passing attempt
    avgScorePct:  number | null; // avg of per-quiz best %
  };
};

export type EvaluationDetail = EvaluationListItem & {
  employeeUserId: string;
  selfScore: number | null;
  selfComment: string | null;
  selfEvaluatedAt: Date | null;
  finalScore: number | null;
  finalComment: string | null;
  evaluatedByLastName: string | null;
  evaluatedByFirstName: string | null;
  evaluatedAt: Date | null;
  references: EvaluationReferences;
};

// ── Private helpers ───────────────────────────────────────────────

function isUnitScoped(grantedKeys: string[]): boolean {
  return (
    !grantedKeys.includes("evaluation:manage") &&
    grantedKeys.includes("evaluation:manage:unit")
  );
}

async function getScopedEmployeeProfileIds(
  scopeUnitIds: string[],
  orgId: string,
): Promise<string[]> {
  if (scopeUnitIds.length === 0) return [];
  const rows = await db
    .select({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .innerJoin(
      userOrgUnits,
      and(
        eq(userOrgUnits.userId, employeeProfiles.userId),
        eq(userOrgUnits.isPrimary, true),
        inArray(userOrgUnits.orgUnitId, scopeUnitIds),
      ),
    )
    .where(eq(employeeProfiles.organizationId, orgId));
  return rows.map((r) => r.id);
}

async function getEvaluationReferences(
  employeeId: string,
  userId: string,
  periodStart: string,
  periodEnd: string,
  orgId: string,
): Promise<EvaluationReferences> {
  const [taskRef, meetingRef, scheduleRef, srRef, quizRows] = await Promise.all([
    db
      .select({
        closedCount: sql<number>`COUNT(*)::int`,
        avgStar:     sql<number | null>`AVG(${tasks.starRating})`,
      })
      .from(tasks)
      .where(
        and(
          eq(tasks.organizationId, orgId),
          eq(tasks.assignedTo, userId),
          eq(tasks.status, "closed"),
          sql`${tasks.closedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date`,
        ),
      )
      .then((r) => r[0]),

    db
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
      )
      .then((r) => r[0]),

    db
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
      )
      .then((r) => r[0]),

    db
      .select({
        // Timestamp-based: бодит ажлын хэмжээ
        completedByTs:  sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'completed' AND ${serviceRequests.completedAt}::date BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
        rejectedByTs:   sql<number>`COUNT(*) FILTER (WHERE ${serviceRequests.status} = 'rejected'  AND ${serviceRequests.rejectedAt}::date  BETWEEN ${periodStart}::date AND ${periodEnd}::date)::int`,
        // Cohort: тухайн хугацаанд ирсэн хүсэлтүүд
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
      )
      .then((r) => r[0]),

    // Standard quiz results — best % per quiz, submitted_at in period. Live excluded.
    db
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
      .groupBy(quizAttempts.quizId),
  ]);

  const quizCount   = quizRows.length;
  const passedCount = quizRows.filter((r) => r.passed).length;
  const avgScorePct = quizCount > 0
    ? Math.round((quizRows.reduce((s, r) => s + r.bestPct, 0) / quizCount) * 10) / 10
    : null;

  const srCompleted = srRef?.completedByTs   ?? 0;
  const srRejected  = srRef?.rejectedByTs    ?? 0;
  const srReceived  = srRef?.receivedCohort  ?? 0;
  const srActive    = srRef?.pendingCohort   ?? 0;
  const cohortDivisor = srReceived - (srRef?.rejectedCohort ?? 0);
  const completionRate = cohortDivisor > 0
    ? Math.round(((srRef?.completedCohort ?? 0) / cohortDivisor) * 1000) / 10
    : null;

  return {
    tasks: {
      closedCount:   taskRef?.closedCount ?? 0,
      avgStarRating: taskRef?.avgStar != null ? Math.round(taskRef.avgStar * 10) / 10 : null,
    },
    meetingTargets: {
      evaluatedCount: meetingRef?.evaluatedCount ?? 0,
      avgScore:       meetingRef?.avgScore != null ? Math.round(meetingRef.avgScore * 10) / 10 : null,
    },
    schedule: {
      workDayCount:   scheduleRef?.workDayCount ?? 0,
      totalWorkHours: scheduleRef?.totalWorkHours ?? 0,
    },
    serviceRequests: {
      receivedCount:   srReceived,
      completedCount:  srCompleted,
      rejectedCount:   srRejected,
      inProgressCount: srActive,
      completionRate,
    },
    quiz: {
      quizCount,
      passedCount,
      avgScorePct,
    },
  };
}

// ── Server Actions ────────────────────────────────────────────────

export async function getActiveEmployeesForEval(): Promise<ActionResult<EmployeeOption[]>> {
  try {
    const { session, grantedKeys } = await requireAnyPermission([...EVAL_PERMS]);
    const orgId  = await getSessionOrgId();
    const scoped = isUnitScoped(grantedKeys);

    let profileIds: string[] | null = null;
    if (scoped) {
      const unitIds = await getUnitScopeIds(session.user.id, orgId);
      profileIds = await getScopedEmployeeProfileIds(unitIds, orgId);
      if (profileIds.length === 0) return { ok: true, data: [] };
    }

    const rows = await db
      .select({
        id:        employeeProfiles.id,
        userId:    employeeProfiles.userId,
        lastName:  users.lastName,
        firstName: users.firstName,
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
      .leftJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
      .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
      .where(
        and(
          eq(employeeProfiles.organizationId, orgId),
          eq(employeeProfiles.profileStatus, "active"),
          ...(profileIds ? [inArray(employeeProfiles.id, profileIds)] : []),
        ),
      )
      .orderBy(
        sql`${orgUnits.orderIndex} NULLS LAST`,
        sql`${positions.sortOrder} NULLS LAST`,
        users.lastName,
        users.firstName,
      );

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Ажилтны жагсаалт авахад алдаа гарлаа." };
  }
}

export async function initiateEvaluation(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    const { session, grantedKeys } = await requireAnyPermission([...EVAL_PERMS]);
    const orgId  = await getSessionOrgId();
    const scoped = isUnitScoped(grantedKeys);

    let scopeUnitIds: string[] = [];
    if (scoped) {
      scopeUnitIds = await getUnitScopeIds(session.user.id, orgId);
      if (scopeUnitIds.length === 0) {
        return { ok: false, error: "Таны нэгжид хамаарах ажилтан олдсонгүй." };
      }
    }

    const parsed = initiateEvaluationSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Оруулсан мэдээлэл буруу.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }
    const { employeeId, periodType, periodStart, periodEnd } = parsed.data;

    const [emp] = await db
      .select({ id: employeeProfiles.id, userId: employeeProfiles.userId })
      .from(employeeProfiles)
      .where(
        and(
          eq(employeeProfiles.id, employeeId),
          eq(employeeProfiles.organizationId, orgId),
        ),
      )
      .limit(1);
    if (!emp) return { ok: false, error: "Ажилтан олдсонгүй." };

    if (scoped) {
      const [inScope] = await db
        .select({ orgUnitId: userOrgUnits.orgUnitId })
        .from(userOrgUnits)
        .where(
          and(
            eq(userOrgUnits.userId, emp.userId),
            eq(userOrgUnits.isPrimary, true),
            inArray(userOrgUnits.orgUnitId, scopeUnitIds),
          ),
        )
        .limit(1);
      if (!inScope) {
        return { ok: false, error: "Энэ ажилтан таны нэгжид харьяалагдахгүй байна." };
      }
    }

    const [row] = await db
      .insert(performanceEvaluations)
      .values({
        organizationId: orgId,
        employeeId,
        periodType,
        periodStart,
        periodEnd,
        status:      "initiated",
        initiatedBy: session.user.id,
      })
      .onConflictDoNothing()
      .returning({ id: performanceEvaluations.id });

    if (!row) {
      return {
        ok:    false,
        error: "Энэ ажилтанд тухайн хугацааны үнэлгээ аль хэдийн үүссэн байна.",
      };
    }

    const periodLabel = getPeriodLabel(periodType, periodStart, periodEnd);
    void notify({
      organizationId: orgId,
      userId:         emp.userId,
      actorId:        session.user.id,
      type:           "evaluation_initiated",
      title:          "Гүйцэтгэлийн үнэлгээ эхэллээ",
      body:           (actor) =>
        `${actor} таны ${periodLabel}-н гүйцэтгэлийн үнэлгээг эхлүүллээ.`,
      link: `/evaluations/${row.id}`,
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "evaluation.initiated",
      targetType: "performance_evaluation",
      targetId: row.id,
      summary: `${periodLabel} гүйцэтгэлийн үнэлгээ эхлүүллээ`,
      metadata: { employeeId, periodType },
    });

    revalidatePath("/evaluations");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Үнэлгээ эхлүүлэхэд алдаа гарлаа." };
  }
}

export async function getEvaluations(): Promise<ActionResult<EvaluationListItem[]>> {
  try {
    const { session, grantedKeys } = await requireAnyPermission([...EVAL_PERMS]);
    const orgId  = await getSessionOrgId();
    const scoped = isUnitScoped(grantedKeys);

    let profileIds: string[] | null = null;
    if (scoped) {
      const unitIds = await getUnitScopeIds(session.user.id, orgId);
      profileIds = await getScopedEmployeeProfileIds(unitIds, orgId);
      if (profileIds.length === 0) return { ok: true, data: [] };
    }

    const initiatedByUser = alias(users, "initiated_by_user");

    const rows = await db
      .select({
        id:                   performanceEvaluations.id,
        employeeId:           performanceEvaluations.employeeId,
        employeeLastName:     users.lastName,
        employeeFirstName:    users.firstName,
        periodType:           performanceEvaluations.periodType,
        periodStart:          performanceEvaluations.periodStart,
        periodEnd:            performanceEvaluations.periodEnd,
        status:               performanceEvaluations.status,
        initiatedByLastName:  initiatedByUser.lastName,
        initiatedByFirstName: initiatedByUser.firstName,
        createdAt:            performanceEvaluations.createdAt,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .innerJoin(initiatedByUser, eq(performanceEvaluations.initiatedBy, initiatedByUser.id))
      .where(
        and(
          eq(performanceEvaluations.organizationId, orgId),
          ...(profileIds ? [inArray(performanceEvaluations.employeeId, profileIds)] : []),
        ),
      )
      .orderBy(desc(performanceEvaluations.createdAt));

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        periodLabel: getPeriodLabel(r.periodType, r.periodStart, r.periodEnd),
      })),
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Үнэлгээний жагсаалт авахад алдаа гарлаа." };
  }
}

/**
 * Үнэлгээний дэлгэрэнгүй.
 * Хандах боломжтой хэрэглэгчид:
 *   (a) evaluation:manage эсвэл :unit эрхтэй (scope шалгана)
 *   (b) тухайн ажилтан өөрөө (employeeProfile.userId === session.user.id)
 */
export async function getEvaluationById(
  id: string,
): Promise<ActionResult<EvaluationDetail>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    // Эрх — FORBIDDEN шидэхгүйгээр шалгана
    const allPerms  = await getMyPermissions();
    const hasManage = allPerms.includes("*") || EVAL_PERMS.some((p) => allPerms.includes(p));
    const scoped    = isUnitScoped(allPerms);

    const initiatedByUser = alias(users, "initiated_by_user");
    const evaluatedByUser = alias(users, "evaluated_by_user");

    const [row] = await db
      .select({
        id:                   performanceEvaluations.id,
        employeeId:           performanceEvaluations.employeeId,
        employeeUserId:       employeeProfiles.userId,
        employeeLastName:     users.lastName,
        employeeFirstName:    users.firstName,
        periodType:           performanceEvaluations.periodType,
        periodStart:          performanceEvaluations.periodStart,
        periodEnd:            performanceEvaluations.periodEnd,
        status:               performanceEvaluations.status,
        selfScore:            performanceEvaluations.selfScore,
        selfComment:          performanceEvaluations.selfComment,
        selfEvaluatedAt:      performanceEvaluations.selfEvaluatedAt,
        finalScore:           performanceEvaluations.finalScore,
        finalComment:         performanceEvaluations.finalComment,
        evaluatedByLastName:  evaluatedByUser.lastName,
        evaluatedByFirstName: evaluatedByUser.firstName,
        evaluatedAt:          performanceEvaluations.evaluatedAt,
        initiatedByLastName:  initiatedByUser.lastName,
        initiatedByFirstName: initiatedByUser.firstName,
        createdAt:            performanceEvaluations.createdAt,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .innerJoin(initiatedByUser, eq(performanceEvaluations.initiatedBy, initiatedByUser.id))
      .leftJoin(evaluatedByUser, eq(performanceEvaluations.evaluatedBy, evaluatedByUser.id))
      .where(
        and(
          eq(performanceEvaluations.id, id),
          eq(performanceEvaluations.organizationId, orgId),
        ),
      )
      .limit(1);

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };

    const isEmployee = row.employeeUserId === session.user.id;

    // Хандах эрх байхгүй
    if (!hasManage && !isEmployee) {
      return { ok: false, error: "Үнэлгээ олдсонгүй." };
    }

    // :unit scope — ажилтан нэгжид байгаа эсэхийг шалгана (manage эрхтэй үед)
    if (hasManage && scoped) {
      const unitIds    = await getUnitScopeIds(session.user.id, orgId);
      const profileIds = await getScopedEmployeeProfileIds(unitIds, orgId);
      if (!profileIds.includes(row.employeeId) && !isEmployee) {
        return { ok: false, error: "Үнэлгээ олдсонгүй." };
      }
    }

    const references = await getEvaluationReferences(
      row.employeeId,
      row.employeeUserId,
      row.periodStart,
      row.periodEnd,
      orgId,
    );

    return {
      ok: true,
      data: {
        id:                   row.id,
        employeeId:           row.employeeId,
        employeeUserId:       row.employeeUserId,
        employeeLastName:     row.employeeLastName,
        employeeFirstName:    row.employeeFirstName,
        periodType:           row.periodType,
        periodStart:          row.periodStart,
        periodEnd:            row.periodEnd,
        periodLabel:          getPeriodLabel(row.periodType, row.periodStart, row.periodEnd),
        status:               row.status,
        initiatedByLastName:  row.initiatedByLastName,
        initiatedByFirstName: row.initiatedByFirstName,
        createdAt:            row.createdAt,
        selfScore:            row.selfScore,
        selfComment:          row.selfComment,
        selfEvaluatedAt:      row.selfEvaluatedAt,
        finalScore:           row.finalScore,
        finalComment:         row.finalComment,
        evaluatedByLastName:  row.evaluatedByLastName,
        evaluatedByFirstName: row.evaluatedByFirstName,
        evaluatedAt:          row.evaluatedAt,
        references,
      },
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "Үнэлгээний мэдээлэл авахад алдаа гарлаа." };
  }
}

/**
 * Ажилтан өөрийгөө үнэлнэ.
 * Нэвтэрсэн хэрэглэгч тухайн ажилтан байх ёстой.
 * Зөвхөн status=initiated үед боломжтой (нэг удаа).
 */
export async function submitSelfEvaluation(
  evaluationId: string,
  raw: unknown,
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = selfEvaluationSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Оруулсан мэдээлэл буруу.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }
    const { score, comment } = parsed.data;

    const [row] = await db
      .select({
        id:             performanceEvaluations.id,
        status:         performanceEvaluations.status,
        selfScore:      performanceEvaluations.selfScore,
        initiatedBy:    performanceEvaluations.initiatedBy,
        periodType:     performanceEvaluations.periodType,
        periodStart:    performanceEvaluations.periodStart,
        periodEnd:      performanceEvaluations.periodEnd,
        employeeUserId: employeeProfiles.userId,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .where(
        and(
          eq(performanceEvaluations.id, evaluationId),
          eq(performanceEvaluations.organizationId, orgId),
        ),
      )
      .limit(1);

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };
    if (row.employeeUserId !== session.user.id) {
      return { ok: false, error: "Зөвхөн тухайн ажилтан өөрийгөө үнэлж болно." };
    }
    // completed бол ажилтан засаж чадахгүй; initiated/self_evaluated бол засаж болно
    if (row.status === "completed") {
      return { ok: false, error: "Үнэлгээ дууссан тул өөрийн үнэлгээг засах боломжгүй." };
    }
    // initiated → self_evaluated; self_evaluated → хэвээр үлдэнэ (дахин засах)
    const newStatus = row.status === "initiated" ? "self_evaluated" : row.status;

    await db
      .update(performanceEvaluations)
      .set({
        selfScore:       score,
        selfComment:     comment ?? null,
        selfEvaluatedAt: new Date(),
        status:          newStatus,
        updatedAt:       new Date(),
      })
      .where(and(
        eq(performanceEvaluations.id, evaluationId),
        eq(performanceEvaluations.organizationId, orgId),
      ));

    const periodLabel = getPeriodLabel(row.periodType, row.periodStart, row.periodEnd);
    void notify({
      organizationId: orgId,
      userId:         row.initiatedBy,
      actorId:        session.user.id,
      type:           "self_evaluation_submitted",
      title:          "Өөрийн үнэлгээ ирлээ",
      body:           (actor) =>
        `${actor} ${periodLabel}-н өөрийн үнэлгээгээ илгээлээ.`,
      link: `/evaluations/${evaluationId}`,
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "evaluation.self_evaluated",
      targetType: "performance_evaluation",
      targetId: evaluationId,
      summary: `${periodLabel} өөрийн үнэлгээ илгээгдлээ`,
      metadata: { score, newStatus },
    });

    revalidatePath("/evaluations");
    revalidatePath(`/evaluations/${evaluationId}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "Өөрийн үнэлгээ илгээхэд алдаа гарлаа." };
  }
}

/**
 * Удирдлага эцсийн үнэлгээ өгнө.
 * evaluation:manage эсвэл :unit эрх шаардана.
 * completed үнэлгээг дахин засаж болно.
 */
export async function finalizeEvaluation(
  evaluationId: string,
  raw: unknown,
): Promise<ActionResult> {
  try {
    const { session, grantedKeys } = await requireAnyPermission([...EVAL_PERMS]);
    const orgId  = await getSessionOrgId();
    const scoped = isUnitScoped(grantedKeys);

    const parsed = finalizeEvaluationSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Оруулсан мэдээлэл буруу.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }
    const { score, comment } = parsed.data;

    const [row] = await db
      .select({
        id:             performanceEvaluations.id,
        status:         performanceEvaluations.status,
        employeeId:     performanceEvaluations.employeeId,
        periodType:     performanceEvaluations.periodType,
        periodStart:    performanceEvaluations.periodStart,
        periodEnd:      performanceEvaluations.periodEnd,
        employeeUserId: employeeProfiles.userId,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .where(
        and(
          eq(performanceEvaluations.id, evaluationId),
          eq(performanceEvaluations.organizationId, orgId),
        ),
      )
      .limit(1);

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };

    // Удирдлага өөрийн үнэлгээг эцэслэж болохгүй — объектив бус
    if (row.employeeUserId === session.user.id) {
      return { ok: false, error: "Өөрийн үнэлгээг эцэслэх боломжгүй." };
    }

    if (scoped) {
      const unitIds    = await getUnitScopeIds(session.user.id, orgId);
      const profileIds = await getScopedEmployeeProfileIds(unitIds, orgId);
      if (!profileIds.includes(row.employeeId)) {
        return { ok: false, error: "Энэ ажилтан таны нэгжид харьяалагдахгүй байна." };
      }
    }

    const wasCompleted = row.status === "completed";

    await db
      .update(performanceEvaluations)
      .set({
        finalScore:   score,
        finalComment: comment ?? null,
        evaluatedBy:  session.user.id,
        evaluatedAt:  new Date(),
        status:       "completed",
        updatedAt:    new Date(),
      })
      .where(and(
        eq(performanceEvaluations.id, evaluationId),
        eq(performanceEvaluations.organizationId, orgId),
      ));

    const periodLabel = getPeriodLabel(row.periodType, row.periodStart, row.periodEnd);
    void notify({
      organizationId: orgId,
      userId:         row.employeeUserId,
      actorId:        session.user.id,
      type:           "evaluation_completed",
      title:          wasCompleted ? "Үнэлгээ шинэчлэгдлээ" : "Гүйцэтгэлийн үнэлгээ дууслаа",
      body:           (actor) =>
        wasCompleted
          ? `${actor} таны ${periodLabel}-н гүйцэтгэлийн үнэлгээг шинэчиллээ.`
          : `${actor} таны ${periodLabel}-н гүйцэтгэлийн үнэлгээг дуусгалаа.`,
      link: `/evaluations/${evaluationId}`,
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "evaluation.finalized",
      targetType: "performance_evaluation",
      targetId: evaluationId,
      summary: wasCompleted
        ? `${periodLabel} үнэлгээ шинэчлэгдлээ`
        : `${periodLabel} үнэлгээ эцэслэгдлээ`,
      metadata: { score, wasCompleted },
    });

    revalidatePath("/evaluations");
    revalidatePath(`/evaluations/${evaluationId}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Эцсийн үнэлгээ хадгалахад алдаа гарлаа." };
  }
}

// ── Dashboard ─────────────────────────────────────────────────────

export type EvalPerformer = {
  employeeId: string;
  lastName: string;
  firstName: string;
  avgScore: number;
  evalCount: number;
};

export type EvalDashboardData = {
  totalCount: number;
  completedCount: number;
  pendingCount: number;
  selfEvaluatedCount: number;
  avgFinalScore: number | null;
  avgSelfScore: number | null;
  scoreDelta: number | null;
  employeeCount: number;
  trend: Array<{
    periodLabel: string;
    periodStart: string;
    avgFinalScore: number | null;
    avgSelfScore: number | null;
    completedCount: number;
  }>;
  scoreDistribution: Array<{ label: string; count: number }>;
  performers: EvalPerformer[];
};

export async function getEvaluationDashboard(): Promise<ActionResult<EvalDashboardData>> {
  try {
    const { session, grantedKeys } = await requireAnyPermission([...EVAL_PERMS]);
    const orgId  = await getSessionOrgId();
    const scoped = isUnitScoped(grantedKeys);

    let profileIds: string[] | null = null;
    if (scoped) {
      const unitIds = await getUnitScopeIds(session.user.id, orgId);
      profileIds = await getScopedEmployeeProfileIds(unitIds, orgId);
      if (profileIds.length === 0) {
        return {
          ok: true,
          data: {
            totalCount: 0, completedCount: 0, pendingCount: 0, selfEvaluatedCount: 0,
            avgFinalScore: null, avgSelfScore: null, scoreDelta: null, employeeCount: 0,
            trend: [], performers: [],
            scoreDistribution: SCORE_BUCKETS.map((b) => ({ label: b.label, count: 0 })),
          },
        };
      }
    }

    const scopeFilter = profileIds
      ? [inArray(performanceEvaluations.employeeId, profileIds)]
      : [];

    const baseWhere = and(
      eq(performanceEvaluations.organizationId, orgId),
      ...scopeFilter,
    );

    const [statsRow, trendRows, scoreRows, performerRows] = await Promise.all([
      db
        .select({
          total:         sql<number>`COUNT(*)::int`,
          completed:     sql<number>`COUNT(*) FILTER (WHERE ${performanceEvaluations.status} = 'completed')::int`,
          pending:       sql<number>`COUNT(*) FILTER (WHERE ${performanceEvaluations.status} IN ('initiated','self_evaluated'))::int`,
          selfEvaluated: sql<number>`COUNT(*) FILTER (WHERE ${performanceEvaluations.selfScore} IS NOT NULL)::int`,
          avgFinal:      sql<number | null>`ROUND(AVG(${performanceEvaluations.finalScore}) FILTER (WHERE ${performanceEvaluations.status} = 'completed'), 1)`,
          avgSelf:       sql<number | null>`ROUND(AVG(${performanceEvaluations.selfScore}) FILTER (WHERE ${performanceEvaluations.selfScore} IS NOT NULL), 1)`,
          scoreDelta:    sql<number | null>`ROUND(AVG(${performanceEvaluations.selfScore} - ${performanceEvaluations.finalScore}) FILTER (WHERE ${performanceEvaluations.status} = 'completed' AND ${performanceEvaluations.selfScore} IS NOT NULL AND ${performanceEvaluations.finalScore} IS NOT NULL), 1)`,
          employeeCount: sql<number>`COUNT(DISTINCT ${performanceEvaluations.employeeId})::int`,
        })
        .from(performanceEvaluations)
        .where(baseWhere)
        .then((r) => r[0]),

      db
        .select({
          periodType:  performanceEvaluations.periodType,
          periodStart: performanceEvaluations.periodStart,
          periodEnd:   performanceEvaluations.periodEnd,
          avgFinal:    sql<number | null>`ROUND(AVG(${performanceEvaluations.finalScore}) FILTER (WHERE ${performanceEvaluations.status} = 'completed'), 1)`,
          avgSelf:     sql<number | null>`ROUND(AVG(${performanceEvaluations.selfScore}) FILTER (WHERE ${performanceEvaluations.selfScore} IS NOT NULL), 1)`,
          completedCount: sql<number>`COUNT(*) FILTER (WHERE ${performanceEvaluations.status} = 'completed')::int`,
        })
        .from(performanceEvaluations)
        .where(baseWhere)
        .groupBy(
          performanceEvaluations.periodType,
          performanceEvaluations.periodStart,
          performanceEvaluations.periodEnd,
        )
        .orderBy(performanceEvaluations.periodStart),

      db
        .select({ score: performanceEvaluations.finalScore })
        .from(performanceEvaluations)
        .where(
          and(
            eq(performanceEvaluations.organizationId, orgId),
            eq(performanceEvaluations.status, "completed"),
            sql`${performanceEvaluations.finalScore} IS NOT NULL`,
            ...scopeFilter,
          ),
        ),

      db
        .select({
          employeeId: performanceEvaluations.employeeId,
          lastName:   users.lastName,
          firstName:  users.firstName,
          avgScore:   sql<number>`ROUND(AVG(${performanceEvaluations.finalScore}), 1)`,
          evalCount:  sql<number>`COUNT(*)::int`,
        })
        .from(performanceEvaluations)
        .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
        .innerJoin(users, eq(employeeProfiles.userId, users.id))
        .where(
          and(
            eq(performanceEvaluations.organizationId, orgId),
            eq(performanceEvaluations.status, "completed"),
            ...scopeFilter,
          ),
        )
        .groupBy(performanceEvaluations.employeeId, users.lastName, users.firstName)
        .orderBy(sql`AVG(${performanceEvaluations.finalScore}) DESC NULLS LAST`),
    ]);

    const buckets = SCORE_BUCKETS.map((b) => ({ label: b.label, min: b.min, max: b.max, count: 0 }));
    for (const { score } of scoreRows) {
      if (score == null) continue;
      const b = buckets.find((b) => score >= b.min && score <= b.max);
      if (b) b.count++;
    }

    return {
      ok: true,
      data: {
        totalCount:         statsRow?.total         ?? 0,
        completedCount:     statsRow?.completed     ?? 0,
        pendingCount:       statsRow?.pending       ?? 0,
        selfEvaluatedCount: statsRow?.selfEvaluated ?? 0,
        avgFinalScore:      statsRow?.avgFinal      ?? null,
        avgSelfScore:       statsRow?.avgSelf       ?? null,
        scoreDelta:         statsRow?.scoreDelta    ?? null,
        employeeCount:      statsRow?.employeeCount ?? 0,
        trend: trendRows.map((r) => ({
          periodLabel:   getPeriodLabel(r.periodType, r.periodStart, r.periodEnd),
          periodStart:   r.periodStart,
          avgFinalScore: r.avgFinal,
          avgSelfScore:  r.avgSelf,
          completedCount: r.completedCount,
        })),
        scoreDistribution: buckets.map(({ label, count }) => ({ label, count })),
        performers: performerRows.map((r) => ({
          employeeId: r.employeeId,
          lastName:   r.lastName,
          firstName:  r.firstName,
          avgScore:   Number(r.avgScore),
          evalCount:  r.evalCount,
        })),
      },
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Дашбоардын мэдээлэл авахад алдаа гарлаа." };
  }
}

// ── My evaluation history ─────────────────────────────────────────

export type MyEvaluationItem = {
  id: string;
  periodType: string;
  periodStart: string;
  periodEnd: string;
  periodLabel: string;
  status: string;
  selfScore: number | null;
  selfComment: string | null;
  selfEvaluatedAt: Date | null;
  finalScore: number | null;
  finalComment: string | null;
  evaluatedAt: Date | null;
  evaluatedByLastName: string | null;
  evaluatedByFirstName: string | null;
};

export async function getMyEvaluationHistory(): Promise<ActionResult<MyEvaluationItem[]>> {
  try {
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const evaluatedByUser = alias(users, "evaluated_by_user");

    const rows = await db
      .select({
        id:                   performanceEvaluations.id,
        periodType:           performanceEvaluations.periodType,
        periodStart:          performanceEvaluations.periodStart,
        periodEnd:            performanceEvaluations.periodEnd,
        status:               performanceEvaluations.status,
        selfScore:            performanceEvaluations.selfScore,
        selfComment:          performanceEvaluations.selfComment,
        selfEvaluatedAt:      performanceEvaluations.selfEvaluatedAt,
        finalScore:           performanceEvaluations.finalScore,
        finalComment:         performanceEvaluations.finalComment,
        evaluatedAt:          performanceEvaluations.evaluatedAt,
        evaluatedByLastName:  evaluatedByUser.lastName,
        evaluatedByFirstName: evaluatedByUser.firstName,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .leftJoin(evaluatedByUser, eq(performanceEvaluations.evaluatedBy, evaluatedByUser.id))
      .where(
        and(
          eq(performanceEvaluations.organizationId, orgId),
          eq(employeeProfiles.userId, session.user.id),
        ),
      )
      .orderBy(desc(performanceEvaluations.periodStart));

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        periodLabel: getPeriodLabel(r.periodType, r.periodStart, r.periodEnd),
      })),
    };
  } catch (err) {
    if (err instanceof AuthError && err.code === "UNAUTHENTICATED") {
      return { ok: false, error: "Нэвтрэх шаардлагатай." };
    }
    return { ok: false, error: "Үнэлгээний түүх авахад алдаа гарлаа." };
  }
}
