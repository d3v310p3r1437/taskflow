"use server";

import { eq, and, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  userOrgUnits,
  orgUnits,
  positions,
  plans,
  planItems,
  planItemCollaborators,
  fulfillments,
  tasks,
  evaluationCriteria,
  gradeScale as gradeScaleTable,
} from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { computeCompositeScore, scoreToGrade } from "@/lib/composite-score";
import type { CriteriaWeight, GradeScaleEntry } from "@/lib/composite-score";

const FULFILLMENT_PRIORITY: Record<string, number> = {
  approved: 3,
  submitted: 2,
  draft: 1,
  rejected: 0,
};

// ── Types ─────────────────────────────────────────────────────

export type PlanOption = {
  id: string;
  title: string;
  periodType: string;
  periodYear: number;
  periodQuarter: number | null;
  periodMonth: number | null;
  status: string;
  orgUnitName: string | null;
};

export type UserCompositeScore = {
  userId: string;
  userName: string;
  unitName: string | null;
  positionName: string | null;
  /** Average fulfillment % of plan items this user owns/collaborates on. null = no items. */
  planFulfillmentPct: number | null;
  planItemCount: number;
  /** done / (total − cancelled) × 100. null = no tasks or all cancelled. */
  directorTaskPct: number | null;
  taskDone: number;
  taskEffective: number;
  compositeScore: number | null;
  grade: string | null;
  gradeLabel: string | null;
};

export type CompositeEvaluationResult = {
  users: UserCompositeScore[];
  planTitle: string | null;
  criteria: { key: string; label: string; weight: number }[];
};

// ── Plan list ─────────────────────────────────────────────────

export async function getEvaluablePlans(): Promise<PlanOption[]> {
  const session = await requirePermission("evaluations:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const rows = await db
    .select({
      id: plans.id,
      title: plans.title,
      periodType: plans.periodType,
      periodYear: plans.periodYear,
      periodQuarter: plans.periodQuarter,
      periodMonth: plans.periodMonth,
      status: plans.status,
      orgUnitName: orgUnits.name,
    })
    .from(plans)
    .leftJoin(orgUnits, eq(plans.orgUnitId, orgUnits.id))
    .where(orgId ? eq(plans.organizationId, orgId) : undefined)
    .orderBy(plans.periodYear, plans.createdAt);

  return rows.map((r) => ({
    ...r,
    periodType: r.periodType as string,
    status: r.status as string,
    orgUnitName: r.orgUnitName ?? null,
  }));
}

// ── Composite score per user ──────────────────────────────────

export async function getCompositeEvaluations(
  planId: string
): Promise<CompositeEvaluationResult> {
  const session = await requirePermission("evaluations:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  // Resolve plan + validate org access
  const [planRow] = await db
    .select({
      organizationId: plans.organizationId,
      title: plans.title,
      startDate: plans.startDate,
      endDate: plans.endDate,
    })
    .from(plans)
    .where(eq(plans.id, planId))
    .limit(1);

  if (!planRow) return { users: [], planTitle: null, criteria: [] };

  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (planRow.organizationId !== orgId) return { users: [], planTitle: null, criteria: [] };
  }

  const targetOrgId = planRow.organizationId;

  // ── Criteria + grade scale (parallel) ────────────────────
  const [criteriaRows, gradeRows] = await Promise.all([
    db
      .select({
        key: evaluationCriteria.key,
        label: evaluationCriteria.label,
        weight: evaluationCriteria.weight,
      })
      .from(evaluationCriteria)
      .where(
        and(
          eq(evaluationCriteria.organizationId, targetOrgId),
          eq(evaluationCriteria.isActive, true)
        )
      )
      .orderBy(evaluationCriteria.orderIndex),
    db
      .select({
        grade: gradeScaleTable.grade,
        minScore: gradeScaleTable.minScore,
        maxScore: gradeScaleTable.maxScore,
        label: gradeScaleTable.label,
      })
      .from(gradeScaleTable)
      .where(eq(gradeScaleTable.organizationId, targetOrgId))
      .orderBy(gradeScaleTable.orderIndex),
  ]);

  const criteria: CriteriaWeight[] = criteriaRows.map((c) => ({
    key: c.key,
    weight: parseFloat(c.weight),
  }));
  const criteriaForDisplay = criteriaRows.map((c) => ({
    key: c.key,
    label: c.label,
    weight: parseFloat(c.weight),
  }));
  const gradeScale: GradeScaleEntry[] = gradeRows.map((g) => ({
    grade: g.grade,
    minScore: parseFloat(g.minScore),
    maxScore: parseFloat(g.maxScore),
    label: g.label,
  }));

  // ── Users in org ─────────────────────────────────────────
  const userRows = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(and(eq(users.organizationId, targetOrgId), eq(users.isActive, true)));

  if (userRows.length === 0) {
    return { users: [], planTitle: planRow.title, criteria: criteriaForDisplay };
  }
  const userIds = userRows.map((u) => u.id);

  // ── Primary org unit + position per user ─────────────────
  const assignmentRows = await db
    .select({
      userId: userOrgUnits.userId,
      unitName: orgUnits.name,
      positionName: positions.name,
    })
    .from(userOrgUnits)
    .leftJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
    .where(
      and(inArray(userOrgUnits.userId, userIds), eq(userOrgUnits.isPrimary, true))
    );
  const assignMap = new Map<string, { unitName: string | null; positionName: string | null }>();
  for (const row of assignmentRows) {
    assignMap.set(row.userId, {
      unitName: row.unitName ?? null,
      positionName: row.positionName ?? null,
    });
  }

  // ── Plan items for this plan ─────────────────────────────
  const itemRows = await db
    .select({ id: planItems.id, ownerId: planItems.ownerId })
    .from(planItems)
    .where(eq(planItems.planId, planId));

  const allPlanItemIds = itemRows.map((i) => i.id);

  // user → set of plan item IDs
  const userPlanItems = new Map<string, Set<string>>();
  for (const item of itemRows) {
    if (item.ownerId) {
      const set = userPlanItems.get(item.ownerId) ?? new Set();
      set.add(item.id);
      userPlanItems.set(item.ownerId, set);
    }
  }
  if (allPlanItemIds.length > 0) {
    const collabRows = await db
      .select({
        planItemId: planItemCollaborators.planItemId,
        userId: planItemCollaborators.userId,
      })
      .from(planItemCollaborators)
      .where(inArray(planItemCollaborators.planItemId, allPlanItemIds));
    for (const row of collabRows) {
      const set = userPlanItems.get(row.userId) ?? new Set();
      set.add(row.planItemId);
      userPlanItems.set(row.userId, set);
    }
  }

  // Best fulfillment per plan item
  const bestFulfillMap = new Map<string, number>(); // itemId → %
  if (allPlanItemIds.length > 0) {
    const fulfillRows = await db
      .select({
        planItemId: fulfillments.planItemId,
        percentage: fulfillments.percentage,
        status: fulfillments.status,
      })
      .from(fulfillments)
      .where(inArray(fulfillments.planItemId, allPlanItemIds));

    const priorityTracker = new Map<string, { pct: number; priority: number }>();
    for (const f of fulfillRows) {
      const prio = FULFILLMENT_PRIORITY[f.status] ?? 0;
      const existing = priorityTracker.get(f.planItemId);
      if (!existing || prio > existing.priority) {
        priorityTracker.set(f.planItemId, { pct: parseFloat(f.percentage), priority: prio });
      }
    }
    for (const [id, val] of priorityTracker) {
      bestFulfillMap.set(id, val.pct);
    }
  }

  // ── Tasks in plan period ─────────────────────────────────
  // Date anchor: COALESCE(due_date, created_at::date) — use due_date when set,
  // otherwise fall back to created_at date so unscheduled tasks still count.
  const taskRows = await db
    .select({
      assignedTo: tasks.assignedTo,
      status: tasks.status,
    })
    .from(tasks)
    .where(
      and(
        eq(tasks.organizationId, targetOrgId),
        isNotNull(tasks.assignedTo),
        inArray(tasks.assignedTo, userIds),
        sql`COALESCE(${tasks.dueDate}, ${tasks.createdAt}::date) BETWEEN ${planRow.startDate}::date AND ${planRow.endDate}::date`
      )
    );

  const taskMap = new Map<string, { done: number; cancelled: number; total: number }>();
  for (const task of taskRows) {
    if (!task.assignedTo) continue;
    const entry = taskMap.get(task.assignedTo) ?? { done: 0, cancelled: 0, total: 0 };
    entry.total++;
    if (task.status === "done") entry.done++;
    if (task.status === "cancelled") entry.cancelled++;
    taskMap.set(task.assignedTo, entry);
  }

  // ── Compute per user ─────────────────────────────────────
  const resultUsers: UserCompositeScore[] = userRows.map((user) => {
    const assignment = assignMap.get(user.id);
    const itemIds = userPlanItems.get(user.id) ?? new Set();
    const itemCount = itemIds.size;

    // Plan fulfillment: avg of items' best fulfillment (unfulfilled items = 0%)
    let planFulfillmentPct: number | null = null;
    if (itemCount > 0) {
      let sum = 0;
      for (const itemId of itemIds) {
        sum += bestFulfillMap.get(itemId) ?? 0;
      }
      planFulfillmentPct = Math.round((sum / itemCount) * 100) / 100;
    }

    // Director tasks: done / (total − cancelled) × 100
    const taskEntry = taskMap.get(user.id);
    let directorTaskPct: number | null = null;
    let taskDone = 0;
    let taskEffective = 0;
    if (taskEntry) {
      taskDone = taskEntry.done;
      taskEffective = taskEntry.total - taskEntry.cancelled;
      if (taskEffective > 0) {
        directorTaskPct = Math.round((taskDone / taskEffective) * 100 * 100) / 100;
      }
      // effective = 0 (all cancelled) → directorTaskPct stays null
    }

    const compositeScore = computeCompositeScore(planFulfillmentPct, directorTaskPct, criteria);
    const gradeResult = scoreToGrade(compositeScore, gradeScale);

    return {
      userId: user.id,
      userName: user.name,
      unitName: assignment?.unitName ?? null,
      positionName: assignment?.positionName ?? null,
      planFulfillmentPct,
      planItemCount: itemCount,
      directorTaskPct,
      taskDone,
      taskEffective,
      compositeScore,
      grade: gradeResult?.grade ?? null,
      gradeLabel: gradeResult?.label ?? null,
    };
  });

  return {
    users: resultUsers,
    planTitle: planRow.title,
    criteria: criteriaForDisplay,
  };
}
