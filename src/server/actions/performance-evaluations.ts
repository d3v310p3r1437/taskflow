"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { performanceEvaluations } from "@/db/schema/performance-evaluations";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { userOrgUnits, users } from "@/db/schema/users";
import { orgUnits, positions } from "@/db/schema/organizations";
import {
  getTaskStats,
  getMeetingStats,
  getScheduleStats,
  getServiceRequestStats,
  getQuizStats,
  type MetricCtx,
} from "@/lib/kpi/metrics";
import { computeUserKpi } from "@/lib/kpi/compute";
import { getUserOkrEvalStats } from "@/lib/okr/eval-refs";
import { getPlanFulfillmentStats } from "@/lib/plans/metrics";
import { getEvalConfig } from "@/lib/evaluations/config";
import { compositeScore, withDisabledCriteria, needsDeviationReason, MAX_SILENT_DEVIATION, type CompositeResult, type CriteriaWeights, type GradeBand } from "@/lib/evaluations/composite";
import type { KpiGrade } from "@/db/schema/kpi";
import {
  requireSession,
  requireAnyPermission,
  getSessionOrgId,
  getMyPermissions,
  AuthError,
  getUnitScopeIds,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import {
  checkSelfEvaluation, checkFinalize, checkReopen, checkCancel, hasOrgEvaluationManage, bucketScores, SCORE_BUCKETS,
} from "@/lib/evaluations/transitions";
import { zodFieldErrors, type ActionResult } from "./types";
import { writeAuditLog } from "@/lib/audit";
import {
  initiateEvaluationSchema,
  selfEvaluationSchema,
  finalizeEvaluationSchema,
  reopenEvaluationSchema,
  cancelEvaluationSchema,
} from "@/lib/validators/performance-evaluations";
import { getPeriodLabel, isConsistentPeriod } from "@/lib/utils/period";
import { eq, and, desc, sql, inArray } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { expectTransitioned, staleAsResult, unchangedSince } from "@/lib/state-guard";
import { getOrgModules, requireModule } from "@/lib/modules/state";

const EVAL_PERMS = ["evaluation:manage", "evaluation:manage:unit"] as const;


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
  kpi: {
    totalScore: number | null;   // жинтэй дундаж биелэлт % (null бол жин алга)
    kpiCount:   number;          // хамаарах KPI тоо
    grade:      KpiGrade | null; // 🟢/🟡/🔴
  };
  // RM-01b: plan fulfilment (70% part of the composite score)
  plans: {
    itemCount:     number;
    reportedCount: number;
    avgPct:        number | null;
  };
  /** RM-01b: suggested composite score (null in snapshots older than RM-01b). Config frozen with it. */
  composite: (CompositeResult & { weights: CriteriaWeights; grades: GradeBand[] }) | null;
  // 🔴 OKR — ЗӨВХӨН хэлэлцүүлгийн контекст, оноонд НӨЛӨӨЛӨХГҮЙ.
  okr: {
    objectiveCount: number;
    achievedCount:  number;
    avgProgress:    number | null;
    objectives: {
      id:       string;
      title:    string;
      status:   string;
      progress: number | null;
    }[];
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
  /** EVAL-006: set when the references come from the snapshot frozen at finalize (otherwise live). */
  referencesAsOf: Date | null;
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
  // EVAL-008 / Q-31: any membership (primary or secondary) puts the employee in scope
  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinct({ id: employeeProfiles.id })
    .from(employeeProfiles)
    .innerJoin(
      userOrgUnits,
      and(
        eq(userOrgUnits.userId, employeeProfiles.userId),
        inArray(userOrgUnits.orgUnitId, scopeUnitIds),
      ),
    )
    .where(eq(employeeProfiles.organizationId, orgId)));
  return rows.map((r) => r.id);
}

async function getEvaluationReferences(
  employeeId: string,
  userId: string,
  periodStart: string,
  periodEnd: string,
  orgId: string,
): Promise<EvaluationReferences> {
  // Эх сурвалж бүрийн тооцоо src/lib/kpi/metrics.ts дотор нэг эх сурвалжтай —
  // KPI автомат биелэлт мөн эндээс уншина (давхардсан тооцоо байхгүй).
  const ctx: MetricCtx = { orgId, userId, employeeId, periodStart, periodEnd };
  const [taskRef, meetingRef, scheduleRef, srRef, quizRef, kpi, okr, planRef, config, enabledModules] = await Promise.all([
    getTaskStats(ctx),
    getMeetingStats(ctx),
    getScheduleStats(ctx),
    getServiceRequestStats(ctx),
    getQuizStats(ctx),
    computeUserKpi({ orgId, userId, periodStart, periodEnd }),
    // 🔴 OKR — зөвхөн контекст лавлагаа, оноонд нөлөөлөхгүй.
    getUserOkrEvalStats(orgId, userId, periodStart, periodEnd),
    getPlanFulfillmentStats(orgId, userId, periodStart, periodEnd),
    getEvalConfig(orgId),
    getOrgModules(orgId),
  ]);
  // RM-23: унтраалттай модулийн шалгуур = өгөгдөлгүй (null) → жин нь бусад шалгуурт хуваарилагдана.
  const composite = compositeScore(
    withDisabledCriteria({ plan_fulfillment: planRef.avgPct, meeting_assignments: meetingRef.avgScore }, enabledModules),
    config.weights, config.grades,
  );

  return {
    tasks: {
      closedCount:   taskRef.closedCount,
      avgStarRating: taskRef.avgStarRating,
    },
    meetingTargets: {
      evaluatedCount: meetingRef.evaluatedCount,
      avgScore:       meetingRef.avgScore,
    },
    schedule: {
      workDayCount:   scheduleRef.workDayCount,
      totalWorkHours: scheduleRef.totalWorkHours,
    },
    serviceRequests: {
      receivedCount:   srRef.receivedCount,
      completedCount:  srRef.completedCount,
      rejectedCount:   srRef.rejectedCount,
      inProgressCount: srRef.inProgressCount,
      completionRate:  srRef.completionRate,
    },
    quiz: {
      quizCount:   quizRef.quizCount,
      passedCount: quizRef.passedCount,
      avgScorePct: quizRef.avgScorePct,
    },
    kpi: {
      totalScore: kpi.totalScore,
      kpiCount:   kpi.kpiCount,
      grade:      kpi.totalGrade,
    },
    okr: {
      objectiveCount: okr.objectiveCount,
      achievedCount:  okr.achievedCount,
      avgProgress:    okr.avgProgress,
      objectives:     okr.objectives,
    },
    plans: {
      itemCount:     planRef.itemCount,
      reportedCount: planRef.reportedCount,
      avgPct:        planRef.avgPct,
    },
    composite: { ...composite, weights: config.weights, grades: config.grades },
  };
}

/** EVAL-006: an older snapshot may lack sections added later — fill them so the page never breaks. */
function withReferenceDefaults(s: Partial<EvaluationReferences>): EvaluationReferences {
  return {
    tasks:           { closedCount: 0, avgStarRating: null, ...s.tasks },
    meetingTargets:  { evaluatedCount: 0, avgScore: null, ...s.meetingTargets },
    schedule:        { workDayCount: 0, totalWorkHours: 0, ...s.schedule },
    serviceRequests: { completedCount: 0, rejectedCount: 0, receivedCount: 0, inProgressCount: 0, completionRate: null, ...s.serviceRequests },
    quiz:            { quizCount: 0, passedCount: 0, avgScorePct: null, ...s.quiz },
    kpi:             { totalScore: null, kpiCount: 0, grade: null, ...s.kpi },
    okr:             { objectiveCount: 0, achievedCount: 0, avgProgress: null, objectives: [], ...s.okr },
    plans:           { itemCount: 0, reportedCount: 0, avgPct: null, ...s.plans },
    composite:       s.composite ?? null,
  };
}

// ── Server Actions ────────────────────────────────────────────────

export async function getActiveEmployeesForEval(): Promise<ActionResult<EmployeeOption[]>> {
  try {
    await requireModule("evaluations");
    const { session, grantedKeys } = await requireAnyPermission([...EVAL_PERMS]);
    const orgId  = await getSessionOrgId();
    const scoped = isUnitScoped(grantedKeys);

    let profileIds: string[] | null = null;
    if (scoped) {
      const unitIds = await getUnitScopeIds(session.user.id, orgId);
      profileIds = await getScopedEmployeeProfileIds(unitIds, orgId);
      if (profileIds.length === 0) return { ok: true, data: [] };
    }

    const rows = await withOrg(orgId, (tx) => tx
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
      ));

    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Ажилтны жагсаалт авахад алдаа гарлаа." };
  }
}

export async function initiateEvaluation(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requireModule("evaluations");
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

    // EVAL-005 / Q-07: the period must match its type (a "month" is one calendar month, …)
    if (!isConsistentPeriod(periodType, periodStart, periodEnd)) {
      return { ok: false, error: "Хугацааны төрөл ба огноо таарахгүй байна.", fieldErrors: { periodStart: "Хугацааны төрөл ба огноо таарахгүй байна." } };
    }

    const [emp] = await withOrg(orgId, (tx) => tx
      .select({ id: employeeProfiles.id, userId: employeeProfiles.userId, profileStatus: employeeProfiles.profileStatus })
      .from(employeeProfiles)
      .where(
        and(
          eq(employeeProfiles.id, employeeId),
          eq(employeeProfiles.organizationId, orgId),
        ),
      )
      .limit(1));
    if (!emp) return { ok: false, error: "Ажилтан олдсонгүй." };
    // EVAL-005 / Q-07: only active employees (not on leave / archived) — same list as the picker
    if (emp.profileStatus !== "active") {
      return { ok: false, error: "Зөвхөн идэвхтэй ажилтанд үнэлгээ эхлүүлнэ (чөлөөтэй эсвэл гарсан ажилтан биш)." };
    }

    if (scoped) {
      // EVAL-008 / Q-31: same rule as the list — any membership in scope
      const [inScope] = await db
        .select({ orgUnitId: userOrgUnits.orgUnitId })
        .from(userOrgUnits)
        .where(
          and(
            eq(userOrgUnits.userId, emp.userId),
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

    let restarted = false;
    let created = row;
    if (!created) {
      // A cancelled evaluation of the same period is restarted fresh (the period stays unique)
      const [again] = await db
        .update(performanceEvaluations)
        .set({
          periodType, status: "initiated", initiatedBy: session.user.id,
          selfScore: null, selfComment: null, selfEvaluatedAt: null,
          finalScore: null, finalComment: null, evaluatedBy: null, evaluatedAt: null,
          referenceSnapshot: null, referenceSnapshotAt: null,
          createdAt: new Date(), updatedAt: new Date(),
        })
        .where(and(
          eq(performanceEvaluations.organizationId, orgId),
          eq(performanceEvaluations.employeeId, employeeId),
          eq(performanceEvaluations.periodStart, periodStart),
          eq(performanceEvaluations.periodEnd, periodEnd),
          eq(performanceEvaluations.status, "cancelled"),
        ))
        .returning({ id: performanceEvaluations.id });
      if (!again) {
        return {
          ok:    false,
          error: "Энэ ажилтанд тухайн хугацааны үнэлгээ аль хэдийн үүссэн байна.",
        };
      }
      created = again;
      restarted = true;
    }
    const row2 = created;

    const periodLabel = getPeriodLabel(periodType, periodStart, periodEnd);
    void notify({
      organizationId: orgId,
      userId:         emp.userId,
      actorId:        session.user.id,
      type:           "evaluation_initiated",
      title:          "Гүйцэтгэлийн үнэлгээ эхэллээ",
      body:           (actor) =>
        `${actor} таны ${periodLabel}-н гүйцэтгэлийн үнэлгээг эхлүүллээ.`,
      link: `/evaluations/${row2.id}`,
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "evaluation.initiated",
      targetType: "performance_evaluation",
      targetId: row2.id,
      summary: `${periodLabel} гүйцэтгэлийн үнэлгээ эхлүүллээ`,
      metadata: { employeeId, periodType, restartedAfterCancel: restarted },
    });

    revalidatePath("/evaluations");
    return { ok: true, data: { id: row2.id } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Үнэлгээ эхлүүлэхэд алдаа гарлаа." };
  }
}

export async function getEvaluations(): Promise<ActionResult<EvaluationListItem[]>> {
  try {
    await requireModule("evaluations");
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

    const rows = await withOrg(orgId, (tx) => tx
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
      .orderBy(desc(performanceEvaluations.createdAt)));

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
    await requireModule("evaluations");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    // Эрх — FORBIDDEN шидэхгүйгээр шалгана
    const allPerms  = await getMyPermissions();
    const hasManage = allPerms.includes("*") || EVAL_PERMS.some((p) => allPerms.includes(p));
    const scoped    = isUnitScoped(allPerms);

    const initiatedByUser = alias(users, "initiated_by_user");
    const evaluatedByUser = alias(users, "evaluated_by_user");

    const [row] = await withOrg(orgId, (tx) => tx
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
        referenceSnapshot:    performanceEvaluations.referenceSnapshot,
        referenceSnapshotAt:  performanceEvaluations.referenceSnapshotAt,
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
      .limit(1));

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

    // EVAL-006: a completed evaluation shows the references frozen at finalize
    const frozen = row.status === "completed" && row.referenceSnapshot != null;
    const references = frozen
      ? withReferenceDefaults(row.referenceSnapshot as Partial<EvaluationReferences>)
      : await getEvaluationReferences(row.employeeId, row.employeeUserId, row.periodStart, row.periodEnd, orgId);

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
        referencesAsOf:       frozen ? row.referenceSnapshotAt : null,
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
    await requireModule("evaluations");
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

    const [row] = await withOrg(orgId, (tx) => tx
      .select({
        id:             performanceEvaluations.id,
        status:         performanceEvaluations.status,
        updatedAt:      performanceEvaluations.updatedAt,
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
      .limit(1));

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };
    // completed бол ажилтан засаж чадахгүй; initiated → self_evaluated; self_evaluated → хэвээр
    const selfCheck = checkSelfEvaluation({ status: row.status, employeeUserId: row.employeeUserId, sessionUserId: session.user.id });
    if (!selfCheck.ok) return { ok: false, error: selfCheck.error };
    const newStatus = selfCheck.newStatus;

    // EVAL-001: write only over the state that was checked (no lost update of a finalized evaluation)
    const selfWrite = await staleAsResult(async () => expectTransitioned(await db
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
        eq(performanceEvaluations.status, row.status),
        unchangedSince(performanceEvaluations.updatedAt, row.updatedAt),
      ))
      .returning({ id: performanceEvaluations.id })));
    if (!selfWrite.ok) return selfWrite;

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
    await requireModule("evaluations");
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

    const [row] = await withOrg(orgId, (tx) => tx
      .select({
        id:             performanceEvaluations.id,
        status:         performanceEvaluations.status,
        updatedAt:      performanceEvaluations.updatedAt,
        employeeId:     performanceEvaluations.employeeId,
        periodType:     performanceEvaluations.periodType,
        periodStart:    performanceEvaluations.periodStart,
        periodEnd:      performanceEvaluations.periodEnd,
        employeeUserId: employeeProfiles.userId,
        selfScore:      performanceEvaluations.selfScore,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .where(
        and(
          eq(performanceEvaluations.id, evaluationId),
          eq(performanceEvaluations.organizationId, orgId),
        ),
      )
      .limit(1));

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };

    // Удирдлага өөрийн үнэлгээг эцэслэж болохгүй — объектив бус
    const finalizeCheck = checkFinalize({ status: row.status, employeeUserId: row.employeeUserId, sessionUserId: session.user.id });
    if (!finalizeCheck.ok) return { ok: false, error: finalizeCheck.error };

    if (scoped) {
      const unitIds    = await getUnitScopeIds(session.user.id, orgId);
      const profileIds = await getScopedEmployeeProfileIds(unitIds, orgId);
      if (!profileIds.includes(row.employeeId)) {
        return { ok: false, error: "Энэ ажилтан таны нэгжид харьяалагдахгүй байна." };
      }
    }

    // EVAL-006: freeze the references the score is based on
    const snapshotAt = new Date();
    const snapshot = await getEvaluationReferences(row.employeeId, row.employeeUserId, row.periodStart, row.periodEnd, orgId);

    // RM-01b: the composite score is a suggestion; a larger deviation needs a written reason.
    if (needsDeviationReason(score, snapshot.composite?.score ?? null) && !comment?.trim()) {
      return {
        ok: false,
        error: `Санал болгосон онооноос (${snapshot.composite!.score}) ${MAX_SILENT_DEVIATION}-аас их зөрж байна — тайлбар бичнэ үү.`,
        fieldErrors: { comment: "Зөрүүгийн шалтгааныг бичнэ үү." },
      };
    }

    const finalWrite = await staleAsResult(async () => expectTransitioned(await db
      .update(performanceEvaluations)
      .set({
        finalScore:   score,
        finalComment: comment ?? null,
        evaluatedBy:  session.user.id,
        evaluatedAt:  snapshotAt,
        status:       "completed",
        referenceSnapshot:   snapshot,
        referenceSnapshotAt: snapshotAt,
        updatedAt:    snapshotAt,
      })
      .where(and(
        eq(performanceEvaluations.id, evaluationId),
        eq(performanceEvaluations.organizationId, orgId),
        eq(performanceEvaluations.status, row.status),
        unchangedSince(performanceEvaluations.updatedAt, row.updatedAt), // re-finalize: second writer loses
      ))
      .returning({ id: performanceEvaluations.id })));
    if (!finalWrite.ok) return finalWrite;

    const periodLabel = getPeriodLabel(row.periodType, row.periodStart, row.periodEnd);
    void notify({
      organizationId: orgId,
      userId:         row.employeeUserId,
      actorId:        session.user.id,
      type:           "evaluation_completed",
      title:          "Гүйцэтгэлийн үнэлгээ дууслаа",
      body:           (actor) => `${actor} таны ${periodLabel}-н гүйцэтгэлийн үнэлгээг дуусгалаа.`,
      link: `/evaluations/${evaluationId}`,
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "evaluation.finalized",
      targetType: "performance_evaluation",
      targetId: evaluationId,
      summary: `${periodLabel} үнэлгээ эцэслэгдлээ`,
      metadata: { score, selfScore: row.selfScore },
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

// ── Reopen (EVAL-002 / Q-07) ──────────────────────────────────────
// A completed evaluation is locked. Only org-wide evaluation:manage reopens it, with a reason;
// the previous final score/comment go to the audit log and stay pre-filled for the re-finalize.

export async function reopenEvaluation(evaluationId: string, raw: unknown): Promise<ActionResult> {
  try {
    await requireModule("evaluations");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    if (!hasOrgEvaluationManage(await getMyPermissions())) {
      return { ok: false, error: "Үнэлгээг дахин нээх эрхгүй (байгууллагын үнэлгээний удирдлагын эрх шаардлагатай)." };
    }

    const parsed = reopenEvaluationSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { reason } = parsed.data;

    const [row] = await withOrg(orgId, (tx) => tx
      .select({
        status:         performanceEvaluations.status,
        updatedAt:      performanceEvaluations.updatedAt,
        finalScore:     performanceEvaluations.finalScore,
        finalComment:   performanceEvaluations.finalComment,
        selfScore:      performanceEvaluations.selfScore,
        evaluatedBy:    performanceEvaluations.evaluatedBy,
        evaluatedAt:    performanceEvaluations.evaluatedAt,
        periodType:     performanceEvaluations.periodType,
        periodStart:    performanceEvaluations.periodStart,
        periodEnd:      performanceEvaluations.periodEnd,
        employeeUserId: employeeProfiles.userId,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .where(and(eq(performanceEvaluations.id, evaluationId), eq(performanceEvaluations.organizationId, orgId)))
      .limit(1));
    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };
    if (row.employeeUserId === session.user.id) return { ok: false, error: "Өөрийн үнэлгээг дахин нээх боломжгүй." };
    const reopenCheck = checkReopen(row.status, row.selfScore !== null);
    if (!reopenCheck.ok) return { ok: false, error: reopenCheck.error };

    const reopened = await staleAsResult(async () => expectTransitioned(await db
      .update(performanceEvaluations)
      .set({ status: reopenCheck.newStatus, referenceSnapshot: null, referenceSnapshotAt: null, updatedAt: new Date() })
      .where(and(
        eq(performanceEvaluations.id, evaluationId),
        eq(performanceEvaluations.status, "completed"),
        unchangedSince(performanceEvaluations.updatedAt, row.updatedAt),
      ))
      .returning({ id: performanceEvaluations.id })));
    if (!reopened.ok) return reopened;

    const periodLabel = getPeriodLabel(row.periodType, row.periodStart, row.periodEnd);
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "evaluation.reopened",
      targetType: "performance_evaluation",
      targetId: evaluationId,
      summary: `${periodLabel} үнэлгээ дахин нээгдлээ`,
      metadata: {
        reason,
        previousFinalScore: row.finalScore,
        previousFinalComment: row.finalComment,
        previousEvaluatedBy: row.evaluatedBy,
        previousEvaluatedAt: row.evaluatedAt,
      },
    });
    for (const userId of new Set([row.employeeUserId, row.evaluatedBy].filter((u): u is string => !!u && u !== session.user.id))) {
      void notify({
        organizationId: orgId,
        userId,
        actorId:        session.user.id,
        type:           "evaluation_reopened",
        title:          "Үнэлгээ дахин нээгдлээ",
        body:           (actor) => `${actor} ${periodLabel}-н гүйцэтгэлийн үнэлгээг дахин нээлээ: ${reason}`,
        link:           `/evaluations/${evaluationId}`,
      });
    }

    revalidatePath("/evaluations");
    revalidatePath(`/evaluations/${evaluationId}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Үнэлгээг дахин нээхэд алдаа гарлаа." };
  }
}

// ── Cancel (4.6 follow-up) ────────────────────────────────────────
// An unfinished evaluation (initiated / self_evaluated) is withdrawn with a reason — e.g. the
// employee left or is on long leave — so it does not stay pending forever. Org-wide
// evaluation:manage only; the same period can be started again later.

export async function cancelEvaluation(evaluationId: string, raw: unknown): Promise<ActionResult> {
  try {
    await requireModule("evaluations");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();
    if (!hasOrgEvaluationManage(await getMyPermissions())) {
      return { ok: false, error: "Үнэлгээг цуцлах эрхгүй (байгууллагын үнэлгээний удирдлагын эрх шаардлагатай)." };
    }

    const parsed = cancelEvaluationSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: "Оруулсан мэдээлэл буруу.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }
    const { reason } = parsed.data;

    const [row] = await withOrg(orgId, (tx) => tx
      .select({
        status:         performanceEvaluations.status,
        updatedAt:      performanceEvaluations.updatedAt,
        selfScore:      performanceEvaluations.selfScore,
        periodType:     performanceEvaluations.periodType,
        periodStart:    performanceEvaluations.periodStart,
        periodEnd:      performanceEvaluations.periodEnd,
        employeeUserId: employeeProfiles.userId,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .where(and(eq(performanceEvaluations.id, evaluationId), eq(performanceEvaluations.organizationId, orgId)))
      .limit(1));
    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };
    if (row.employeeUserId === session.user.id) return { ok: false, error: "Өөрийн үнэлгээг цуцлах боломжгүй." };
    const check = checkCancel(row.status);
    if (!check.ok) return { ok: false, error: check.error };

    const cancelled = await staleAsResult(async () => expectTransitioned(await db
      .update(performanceEvaluations)
      .set({ status: "cancelled", updatedAt: new Date() })
      .where(and(
        eq(performanceEvaluations.id, evaluationId),
        eq(performanceEvaluations.status, row.status),
        unchangedSince(performanceEvaluations.updatedAt, row.updatedAt),
      ))
      .returning({ id: performanceEvaluations.id })));
    if (!cancelled.ok) return cancelled;

    const periodLabel = getPeriodLabel(row.periodType, row.periodStart, row.periodEnd);
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "evaluation.cancelled",
      targetType: "performance_evaluation",
      targetId: evaluationId,
      summary: `${periodLabel} үнэлгээ цуцлагдлаа`,
      metadata: { reason, previousStatus: row.status, selfScore: row.selfScore },
    });
    void notify({
      organizationId: orgId,
      userId:         row.employeeUserId,
      actorId:        session.user.id,
      type:           "evaluation_cancelled",
      title:          "Үнэлгээ цуцлагдлаа",
      body:           (actor) => `${actor} таны ${periodLabel}-н гүйцэтгэлийн үнэлгээг цуцаллаа: ${reason}`,
      link:           `/evaluations/${evaluationId}`,
    });

    revalidatePath("/evaluations");
    revalidatePath(`/evaluations/${evaluationId}`);
    return { ok: true, data: undefined };
  } catch (err) {
    if (err instanceof AuthError) return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    return { ok: false, error: "Үнэлгээг цуцлахад алдаа гарлаа." };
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
  /** EVAL-004: the dashboard covers evaluations whose period starts in this year (null = no data). */
  year: number | null;
  years: number[];
};

export async function getEvaluationDashboard(filters?: { year?: number }): Promise<ActionResult<EvalDashboardData>> {
  try {
    await requireModule("evaluations");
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
            year: null, years: [],
          },
        };
      }
    }

    const scopeFiltersOnly = profileIds
      ? [inArray(performanceEvaluations.employeeId, profileIds)]
      : [];

    // EVAL-004: one year at a time, so a person's average does not mix every cycle ever run
    const yearRows = await db
      .selectDistinct({ y: sql<number>`extract(year from ${performanceEvaluations.periodStart})::int` })
      .from(performanceEvaluations)
      .where(and(eq(performanceEvaluations.organizationId, orgId), ...scopeFiltersOnly));
    const years = yearRows.map((r) => Number(r.y)).sort((a, b) => b - a);
    const year = filters?.year && years.includes(filters.year) ? filters.year : (years[0] ?? null);
    const scopeFilter = [
      ...scopeFiltersOnly,
      ...(year != null ? [sql`extract(year from ${performanceEvaluations.periodStart}) = ${year}`] : []),
    ];

    const baseWhere = and(
      eq(performanceEvaluations.organizationId, orgId),
      ...scopeFilter,
    );

    const [statsRow, trendRows, scoreRows, performerRows] = await Promise.all([
      db
        .select({
          total:         sql<number>`COUNT(*) FILTER (WHERE ${performanceEvaluations.status} <> 'cancelled')::int`,
          completed:     sql<number>`COUNT(*) FILTER (WHERE ${performanceEvaluations.status} = 'completed')::int`,
          pending:       sql<number>`COUNT(*) FILTER (WHERE ${performanceEvaluations.status} IN ('initiated','self_evaluated'))::int`,
          selfEvaluated: sql<number>`COUNT(*) FILTER (WHERE ${performanceEvaluations.selfScore} IS NOT NULL)::int`,
          avgFinal:      sql<number | null>`ROUND(AVG(${performanceEvaluations.finalScore}) FILTER (WHERE ${performanceEvaluations.status} = 'completed'), 1)`,
          avgSelf:       sql<number | null>`ROUND(AVG(${performanceEvaluations.selfScore}) FILTER (WHERE ${performanceEvaluations.selfScore} IS NOT NULL), 1)`,
          scoreDelta:    sql<number | null>`ROUND(AVG(${performanceEvaluations.selfScore} - ${performanceEvaluations.finalScore}) FILTER (WHERE ${performanceEvaluations.status} = 'completed' AND ${performanceEvaluations.selfScore} IS NOT NULL AND ${performanceEvaluations.finalScore} IS NOT NULL), 1)`,
          employeeCount: sql<number>`COUNT(DISTINCT ${performanceEvaluations.employeeId}) FILTER (WHERE ${performanceEvaluations.status} <> 'cancelled')::int`,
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

      withOrg(orgId, (tx) => tx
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
        .orderBy(sql`AVG(${performanceEvaluations.finalScore}) DESC NULLS LAST`)),
    ]);

    const buckets = bucketScores(scoreRows.map((r) => r.score));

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
        year,
        years,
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
    await requireModule("evaluations");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const evaluatedByUser = alias(users, "evaluated_by_user");

    const rows = await withOrg(orgId, (tx) => tx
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
      .orderBy(desc(performanceEvaluations.periodStart)));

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
