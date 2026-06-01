import { db } from "@/db";
import {
  plans,
  planItems,
  fulfillments,
  tasks,
  users,
  auditLogs,
} from "@/db/schema";
import { eq, and, inArray, notInArray, count, desc } from "drizzle-orm";
import { requireSession, isSuperAdmin, getMyPermissions } from "@/lib/rbac";
import { computePlanCompletion } from "@/lib/fulfillment-utils";
import type { FulfillmentMapEntry } from "@/lib/fulfillment-utils";

export type DashboardMetrics = {
  activePlansCount: number;
  avgCompletion: number;
  openTasksCount: number;
  employeeCount: number;
};

export type PlanWithCompletion = {
  id: string;
  title: string;
  periodType: "yearly" | "quarterly" | "monthly";
  periodYear: number;
  officialPct: number;
  preliminaryPct: number;
};

export type TaskStatusCounts = {
  todo: number;
  in_progress: number;
  review: number;
  done: number;
  cancelled: number;
};

export type ActivityEntry = {
  id: string;
  action: string;
  entityType: string;
  userName: string | null;
  createdAt: Date;
};

export type DashboardData = {
  metrics: DashboardMetrics;
  plansWithCompletion: PlanWithCompletion[];
  taskStatusCounts: TaskStatusCounts;
  recentActivity: ActivityEntry[];
  canViewPlans: boolean;
};

export async function getDashboardData(): Promise<DashboardData> {
  const session = await requireSession();
  const userId = session.user.id;
  const superAdmin = await isSuperAdmin(userId);

  const [userRow] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const orgId = userRow?.organizationId;

  const myPermissions = superAdmin ? ["*"] : await getMyPermissions();
  const canViewPlans =
    superAdmin ||
    myPermissions.includes("*") ||
    myPermissions.includes("plans:list");

  // ── Parallel batch 1: all independent queries ────────────────
  const [
    activePlansRaw,
    taskStatusRaw,
    openTasksCountRaw,
    employeeCountRaw,
    recentActivityRaw,
  ] = await Promise.all([
    // Active plans (filtered by scope)
    canViewPlans
      ? db
          .select({
            id: plans.id,
            title: plans.title,
            periodType: plans.periodType,
            periodYear: plans.periodYear,
            usesWeighting: plans.usesWeighting,
          })
          .from(plans)
          .where(
            and(
              eq(plans.status, "active"),
              superAdmin ? undefined : eq(plans.organizationId, orgId),
            ),
          )
      : Promise.resolve([]),

    // Task status GROUP BY — aggregate in DB
    db
      .select({ status: tasks.status, cnt: count() })
      .from(tasks)
      .where(
        superAdmin
          ? undefined
          : canViewPlans
            ? eq(tasks.organizationId, orgId)
            : eq(tasks.assignedTo, userId),
      )
      .groupBy(tasks.status),

    // Open tasks COUNT in DB
    db
      .select({ cnt: count() })
      .from(tasks)
      .where(
        and(
          superAdmin
            ? undefined
            : canViewPlans
              ? eq(tasks.organizationId, orgId)
              : eq(tasks.assignedTo, userId),
          notInArray(tasks.status, ["done", "cancelled"]),
        ),
      ),

    // Employee COUNT in DB
    db
      .select({ cnt: count() })
      .from(users)
      .where(
        and(
          eq(users.isActive, true),
          superAdmin ? undefined : eq(users.organizationId, orgId),
        ),
      ),

    // Recent activity — last 10 audit logs with user name
    db
      .select({
        id: auditLogs.id,
        action: auditLogs.action,
        entityType: auditLogs.entityType,
        firstName: users.firstName,
        lastName: users.lastName,
        createdAt: auditLogs.createdAt,
      })
      .from(auditLogs)
      .leftJoin(users, eq(auditLogs.userId, users.id))
      .where(
        superAdmin ? undefined : eq(auditLogs.organizationId, orgId),
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(10),
  ]);

  // ── Batch 2: plan items + fulfillments via single LEFT JOIN ──
  // Depends on activePlansRaw, so runs after batch 1.
  const planIds = activePlansRaw.map((p) => p.id);
  const planItemsJoined =
    planIds.length > 0
      ? await db
          .select({
            id: planItems.id,
            planId: planItems.planId,
            parentId: planItems.parentId,
            weight: planItems.weight,
            fulfillmentPct: fulfillments.percentage,
            fulfillmentStatus: fulfillments.status,
          })
          .from(planItems)
          .leftJoin(
            fulfillments,
            eq(fulfillments.planItemId, planItems.id),
          )
          .where(inArray(planItems.planId, planIds))
      : [];

  // ── Compute completion per plan (pure JS, uses existing helper) ──
  const plansWithCompletion: PlanWithCompletion[] = activePlansRaw.map(
    (plan) => {
      const items = planItemsJoined.filter((i) => i.planId === plan.id);
      const fulfillmentMap = new Map<string, FulfillmentMapEntry>();
      for (const item of items) {
        if (item.fulfillmentPct !== null && item.fulfillmentStatus !== null) {
          fulfillmentMap.set(item.id, {
            percentage: item.fulfillmentPct,
            status: item.fulfillmentStatus,
          });
        }
      }
      const { officialPct, preliminaryPct } = computePlanCompletion(
        items.map((i) => ({
          id: i.id,
          parentId: i.parentId,
          weight: i.weight,
        })),
        fulfillmentMap,
        plan.usesWeighting,
      );
      return {
        id: plan.id,
        title: plan.title,
        periodType: plan.periodType,
        periodYear: plan.periodYear,
        officialPct: Math.round(officialPct),
        preliminaryPct: Math.round(preliminaryPct),
      };
    },
  );

  // ── Assemble typed task status counts ────────────────────────
  const taskStatusCounts: TaskStatusCounts = {
    todo: 0,
    in_progress: 0,
    review: 0,
    done: 0,
    cancelled: 0,
  };
  for (const row of taskStatusRaw) {
    taskStatusCounts[row.status as keyof TaskStatusCounts] = Number(row.cnt);
  }

  const openTasksCount = Number(openTasksCountRaw[0]?.cnt ?? 0);
  const employeeCount = Number(employeeCountRaw[0]?.cnt ?? 0);
  const avgCompletion =
    plansWithCompletion.length > 0
      ? Math.round(
          plansWithCompletion.reduce((acc, p) => acc + p.preliminaryPct, 0) /
            plansWithCompletion.length,
        )
      : 0;

  const recentActivity: ActivityEntry[] = recentActivityRaw.map((row) => ({
    id: row.id,
    action: row.action,
    entityType: row.entityType,
    userName:
      row.firstName || row.lastName
        ? `${row.lastName ?? ""} ${row.firstName ?? ""}`.trim()
        : null,
    createdAt: row.createdAt,
  }));

  return {
    metrics: {
      activePlansCount: activePlansRaw.length,
      avgCompletion,
      openTasksCount,
      employeeCount,
    },
    plansWithCompletion,
    taskStatusCounts,
    recentActivity,
    canViewPlans,
  };
}
