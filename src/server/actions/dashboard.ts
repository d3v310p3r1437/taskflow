import { db } from "@/db";
import {
  plans,
  planItems,
  fulfillments,
  tasks,
  users,
  auditLogs,
  meetings,
} from "@/db/schema";
import { eq, and, inArray, notInArray, count, desc } from "drizzle-orm";
import { requireSession, isSuperAdmin, getMyPermissions } from "@/lib/rbac";
import { computePlanCompletion } from "@/lib/fulfillment-utils";
import type { FulfillmentMapEntry } from "@/lib/fulfillment-utils";
import { getMeetingById } from "./meetings";
export type { MeetingDetail } from "./meetings";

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

// ── Filter options ────────────────────────────────────────────

export type DashboardFilterOptions = {
  plans: {
    id: string;
    title: string;
    periodType: "yearly" | "quarterly" | "monthly";
    periodYear: number;
  }[];
  meetings: {
    id: string;
    title: string;
    meetingDate: string;
    meetingNo: string | null;
  }[];
  canViewPlans: boolean;
  canViewMeetings: boolean;
};

export async function getDashboardFilterOptions(): Promise<DashboardFilterOptions> {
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
    superAdmin || myPermissions.includes("*") || myPermissions.includes("plans:list");
  const canViewMeetings =
    superAdmin || myPermissions.includes("*") || myPermissions.includes("meetings:list");

  const [planRows, meetingRows] = await Promise.all([
    canViewPlans
      ? db
          .select({
            id: plans.id,
            title: plans.title,
            periodType: plans.periodType,
            periodYear: plans.periodYear,
          })
          .from(plans)
          .where(
            and(
              eq(plans.status, "active"),
              superAdmin ? undefined : eq(plans.organizationId, orgId),
            ),
          )
          .orderBy(desc(plans.periodYear), desc(plans.createdAt))
      : Promise.resolve([]),
    canViewMeetings
      ? db
          .select({
            id: meetings.id,
            title: meetings.title,
            meetingDate: meetings.meetingDate,
            meetingNo: meetings.meetingNo,
          })
          .from(meetings)
          .where(superAdmin ? undefined : eq(meetings.organizationId, orgId))
          .orderBy(desc(meetings.meetingDate), desc(meetings.createdAt))
          .limit(30)
      : Promise.resolve([]),
  ]);

  return {
    plans: planRows as DashboardFilterOptions["plans"],
    meetings: meetingRows as DashboardFilterOptions["meetings"],
    canViewPlans,
    canViewMeetings,
  };
}

// ── Plan-filtered dashboard ───────────────────────────────────

export type PlanDashboardData = {
  plan: {
    id: string;
    title: string;
    periodType: "yearly" | "quarterly" | "monthly";
    periodYear: number;
  };
  officialPct: number;
  preliminaryPct: number;
  itemStatusCounts: { not_started: number; in_progress: number; done: number };
  taskStatusCounts: TaskStatusCounts;
  openTasksCount: number;
  totalItemsCount: number;
};

export async function getDashboardPlanData(
  planId: string,
): Promise<PlanDashboardData | null> {
  const session = await requireSession();
  const userId = session.user.id;
  const superAdmin = await isSuperAdmin(userId);

  const myPermissions = superAdmin ? ["*"] : await getMyPermissions();
  const canViewPlans =
    superAdmin || myPermissions.includes("*") || myPermissions.includes("plans:list");
  if (!canViewPlans) return null;

  const [userRow] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const orgId = userRow?.organizationId;

  const [planRow] = await db
    .select({
      id: plans.id,
      title: plans.title,
      periodType: plans.periodType,
      periodYear: plans.periodYear,
      usesWeighting: plans.usesWeighting,
      organizationId: plans.organizationId,
    })
    .from(plans)
    .where(eq(plans.id, planId))
    .limit(1);

  if (!planRow) return null;
  if (!superAdmin && planRow.organizationId !== orgId) return null;

  // Plan items + their latest fulfillments via LEFT JOIN
  const planItemsJoined = await db
    .select({
      id: planItems.id,
      parentId: planItems.parentId,
      weight: planItems.weight,
      status: planItems.status,
      fulfillmentPct: fulfillments.percentage,
      fulfillmentStatus: fulfillments.status,
    })
    .from(planItems)
    .leftJoin(fulfillments, eq(fulfillments.planItemId, planItems.id))
    .where(eq(planItems.planId, planId));

  // Deduplicate items (LEFT JOIN may produce multiple rows per item when multiple fulfillments exist)
  // Priority: approved > submitted > others
  const fulfillmentMap = new Map<string, FulfillmentMapEntry>();
  const uniqueItemMap = new Map<string, (typeof planItemsJoined)[0]>();
  for (const item of planItemsJoined) {
    if (!uniqueItemMap.has(item.id)) uniqueItemMap.set(item.id, item);
    if (item.fulfillmentPct !== null && item.fulfillmentStatus !== null) {
      const existing = fulfillmentMap.get(item.id);
      const isApproved = item.fulfillmentStatus === "approved";
      const existingIsApproved = existing?.status === "approved";
      if (!existing || (isApproved && !existingIsApproved)) {
        fulfillmentMap.set(item.id, {
          percentage: item.fulfillmentPct,
          status: item.fulfillmentStatus,
        });
      }
    }
  }
  const uniqueItems = Array.from(uniqueItemMap.values());

  // Task status counts for tasks linked to plan items
  const itemIds = uniqueItems.map((i) => i.id);
  const taskStatusRaw =
    itemIds.length > 0
      ? await db
          .select({ status: tasks.status, cnt: count() })
          .from(tasks)
          .where(inArray(tasks.planItemId, itemIds))
          .groupBy(tasks.status)
      : [];

  const { officialPct, preliminaryPct } = computePlanCompletion(
    uniqueItems.map((i) => ({ id: i.id, parentId: i.parentId, weight: i.weight })),
    fulfillmentMap,
    planRow.usesWeighting,
  );

  const itemStatusCounts = { not_started: 0, in_progress: 0, done: 0 };
  for (const item of uniqueItems) {
    itemStatusCounts[item.status as keyof typeof itemStatusCounts]++;
  }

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

  return {
    plan: {
      id: planRow.id,
      title: planRow.title,
      periodType: planRow.periodType,
      periodYear: planRow.periodYear,
    },
    officialPct: Math.round(officialPct),
    preliminaryPct: Math.round(preliminaryPct),
    itemStatusCounts,
    taskStatusCounts,
    openTasksCount: taskStatusCounts.todo + taskStatusCounts.in_progress + taskStatusCounts.review,
    totalItemsCount: uniqueItems.length,
  };
}

// ── Meeting-filtered dashboard ────────────────────────────────

export async function getDashboardMeetingData(
  meetingId: string,
): Promise<import("./meetings").MeetingDetail | null> {
  try {
    return await getMeetingById(meetingId);
  } catch {
    return null;
  }
}
