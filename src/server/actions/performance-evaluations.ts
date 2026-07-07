"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { performanceEvaluations } from "@/db/schema/performance-evaluations";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import { users } from "@/db/schema/users";
import { tasks } from "@/db/schema/tasks";
import { meetingAssignmentTargets } from "@/db/schema/meetings";
import { scheduleEntries, shiftTypes } from "@/db/schema/shift-types";
import { requirePermission, getSessionOrgId, requireSession, AuthError } from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { zodFieldErrors, type ActionResult } from "./types";
import { initiateEvaluationSchema } from "@/lib/validators/performance-evaluations";
import { getPeriodLabel } from "@/lib/utils/period";
import { eq, and, desc, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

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
    /** Дундаж одны үнэлгээ 1–5 шкалаар. null = үнэлгээгүй даалгавар бий эсвэл тоо 0. */
    avgStarRating: number | null;
  };
  meetingTargets: {
    evaluatedCount: number;
    /** Дундаж оноо 0–100% шкалаар. null = оноогүй эсвэл тоо 0. */
    avgScore: number | null;
  };
  schedule: {
    /** scheduleEntries-т бүртгэлтэй ажлын өдрийн тоо (isDayOff=false). */
    workDayCount: number;
    /** Хуваарьт ажлын нийт цаг (shiftTypes.workHours-аас нийлэг). */
    totalWorkHours: number;
  };
};

export type EvaluationDetail = EvaluationListItem & {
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

// ── Helpers ───────────────────────────────────────────────────────

/**
 * Ажилтны тухайн мөчлөгт хамаарах гурван эх сурвалжийн автомат лавлагаа.
 * Гурван query бүр organizationId-аар шүүгдэнэ (cross-tenant цоорхойгүй).
 */
async function getEvaluationReferences(
  employeeId: string,
  userId: string,
  periodStart: string,
  periodEnd: string,
  orgId: string,
): Promise<EvaluationReferences> {
  const [taskRef, meetingRef, scheduleRef] = await Promise.all([
    // 1. Даалгавар — tasks.assignedTo = users.id тул userId ашиглана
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

    // 2. Хурлын үүрэг — meetingAssignmentTargets.assigneeUserId = users.id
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

    // 3. Ажлын хуваарь — scheduleEntries.employeeId = employeeProfiles.id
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
  ]);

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
  };
}

// ── Server Actions ────────────────────────────────────────────────

/** Тухайн байгууллагын идэвхтэй ажилтнуудын жагсаалт (эхлүүлэх формд). */
export async function getActiveEmployeesForEval(): Promise<ActionResult<EmployeeOption[]>> {
  try {
    const orgId = await getSessionOrgId();
    const rows = await db
      .select({
        id:        employeeProfiles.id,
        userId:    employeeProfiles.userId,
        lastName:  users.lastName,
        firstName: users.firstName,
      })
      .from(employeeProfiles)
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          eq(employeeProfiles.organizationId, orgId),
          eq(employeeProfiles.profileStatus, "active"),
        ),
      )
      .orderBy(users.lastName, users.firstName);
    return { ok: true, data: rows };
  } catch {
    return { ok: false, error: "Ажилтны жагсаалт авахад алдаа гарлаа." };
  }
}

/** Үнэлгээ эхлүүлэх — evaluation:manage шаардлагатай. */
export async function initiateEvaluation(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("evaluation:manage");
    const session = await requireSession();
    const orgId   = await getSessionOrgId();

    const parsed = initiateEvaluationSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: "Оруулсан мэдээлэл буруу.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }
    const { employeeId, periodType, periodStart, periodEnd } = parsed.data;

    // Ажилтан тухайн байгууллагынх эсэхийг шалгана (org isolation)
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
    if (!emp) {
      return { ok: false, error: "Ажилтан олдсонгүй." };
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
      .returning({ id: performanceEvaluations.id })
      .onConflictDoNothing();

    if (!row) {
      return {
        ok:    false,
        error: "Энэ ажилтанд тухайн хугацааны үнэлгээ аль хэдийн үүссэн байна.",
      };
    }

    // Ажилтанд мэдэгдэл (fire-and-forget)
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

    revalidatePath("/evaluations");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    if (err instanceof AuthError && err.code === "FORBIDDEN") {
      return { ok: false, error: "Эрх хүрэлцэхгүй байна." };
    }
    return { ok: false, error: "Үнэлгээ эхлүүлэхэд алдаа гарлаа." };
  }
}

/** Байгууллагын бүх үнэлгээний жагсаалт. */
export async function getEvaluations(): Promise<ActionResult<EvaluationListItem[]>> {
  try {
    await requirePermission("evaluation:manage");
    const orgId = await getSessionOrgId();

    const initiatedByUser = alias(users, "initiated_by_user");

    const rows = await db
      .select({
        id:                    performanceEvaluations.id,
        employeeId:            performanceEvaluations.employeeId,
        employeeLastName:      users.lastName,
        employeeFirstName:     users.firstName,
        periodType:            performanceEvaluations.periodType,
        periodStart:           performanceEvaluations.periodStart,
        periodEnd:             performanceEvaluations.periodEnd,
        status:                performanceEvaluations.status,
        initiatedByLastName:   initiatedByUser.lastName,
        initiatedByFirstName:  initiatedByUser.firstName,
        createdAt:             performanceEvaluations.createdAt,
      })
      .from(performanceEvaluations)
      .innerJoin(employeeProfiles, eq(performanceEvaluations.employeeId, employeeProfiles.id))
      .innerJoin(users, eq(employeeProfiles.userId, users.id))
      .innerJoin(initiatedByUser, eq(performanceEvaluations.initiatedBy, initiatedByUser.id))
      .where(eq(performanceEvaluations.organizationId, orgId))
      .orderBy(desc(performanceEvaluations.createdAt));

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        periodLabel: getPeriodLabel(r.periodType, r.periodStart, r.periodEnd),
      })),
    };
  } catch {
    return { ok: false, error: "Үнэлгээний жагсаалт авахад алдаа гарлаа." };
  }
}

/** Үнэлгээний дэлгэрэнгүй + автомат лавлагаа. */
export async function getEvaluationById(
  id: string,
): Promise<ActionResult<EvaluationDetail>> {
  try {
    await requirePermission("evaluation:manage");
    const orgId = await getSessionOrgId();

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
  } catch {
    return { ok: false, error: "Үнэлгээний мэдээлэл авахад алдаа гарлаа." };
  }
}
