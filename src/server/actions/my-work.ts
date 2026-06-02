"use server";

import { and, desc, eq, inArray, ne, notInArray } from "drizzle-orm";
import { db } from "@/db";
import {
  tasks,
  plans,
  planItems,
  planItemCollaborators,
  notifications,
  meetings,
  users,
} from "@/db/schema";
import { requireSession, getSessionOrgId } from "@/lib/rbac";

// ── Types ─────────────────────────────────────────────────────

export type MyWorkTask = {
  id: string;
  title: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "todo" | "in_progress" | "review" | "done" | "cancelled";
  dueDate: string | null;
  progressPercent: number;
  assignedByName: string | null;
  planItemTitle: string | null;
  meetingTitle: string | null;
  isOverdue: boolean;
};

export type MyWorkPlanItem = {
  id: string;
  planId: string;
  planTitle: string;
  title: string;
  status: "not_started" | "in_progress" | "done";
  dueDate: string | null;
  role: "owner" | "collaborator";
};

export type MyWorkNotification = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  createdAt: Date;
};

export type MyWorkData = {
  tasks: MyWorkTask[];
  planItems: MyWorkPlanItem[];
  unreadNotifications: MyWorkNotification[];
};

const PRIORITY_WEIGHT = { urgent: 4, high: 3, medium: 2, low: 1 } as const;

// ── Action ────────────────────────────────────────────────────

export async function getMyWork(): Promise<MyWorkData> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const userId = session.user.id;
  // YYYY-MM-DD string — safe for lexicographic comparison with date columns
  const today = new Date().toISOString().slice(0, 10);

  const [rawTasks, ownerItems, collabItems, unreadNotifications] =
    await Promise.all([
      // Active tasks assigned to me
      db
        .select({
          id:              tasks.id,
          title:           tasks.title,
          priority:        tasks.priority,
          status:          tasks.status,
          dueDate:         tasks.dueDate,
          progressPercent: tasks.progressPercent,
          assignedBy:      tasks.assignedBy,
          planItemTitle:   planItems.title,
          meetingTitle:    meetings.title,
        })
        .from(tasks)
        .leftJoin(planItems, eq(tasks.planItemId, planItems.id))
        .leftJoin(meetings,  eq(tasks.meetingId,  meetings.id))
        .where(
          and(
            eq(tasks.organizationId, orgId),
            eq(tasks.assignedTo, userId),
            notInArray(tasks.status, ["done", "cancelled"]),
          ),
        ),

      // Plan items where I'm the owner (not done, from this org's plans)
      db
        .select({
          id:        planItems.id,
          planId:    planItems.planId,
          planTitle: plans.title,
          title:     planItems.title,
          status:    planItems.status,
          dueDate:   planItems.dueDate,
        })
        .from(planItems)
        .innerJoin(
          plans,
          and(eq(planItems.planId, plans.id), eq(plans.organizationId, orgId)),
        )
        .where(and(eq(planItems.ownerId, userId), ne(planItems.status, "done"))),

      // Plan items where I'm a collaborator (not done)
      db
        .select({
          id:        planItems.id,
          planId:    planItems.planId,
          planTitle: plans.title,
          title:     planItems.title,
          status:    planItems.status,
          dueDate:   planItems.dueDate,
        })
        .from(planItemCollaborators)
        .innerJoin(planItems, eq(planItemCollaborators.planItemId, planItems.id))
        .innerJoin(
          plans,
          and(eq(planItems.planId, plans.id), eq(plans.organizationId, orgId)),
        )
        .where(
          and(
            eq(planItemCollaborators.userId, userId),
            ne(planItems.status, "done"),
          ),
        ),

      // Latest 5 unread notifications
      db
        .select({
          id:        notifications.id,
          type:      notifications.type,
          title:     notifications.title,
          body:      notifications.body,
          link:      notifications.link,
          createdAt: notifications.createdAt,
        })
        .from(notifications)
        .where(
          and(
            eq(notifications.organizationId, orgId),
            eq(notifications.userId, userId),
            eq(notifications.isRead, false),
          ),
        )
        .orderBy(desc(notifications.createdAt))
        .limit(5),
    ]);

  // Resolve assignedBy user names in one batch
  const assignerIds = [...new Set(rawTasks.map((t) => t.assignedBy))];
  const assignerRows =
    assignerIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, assignerIds))
      : [];
  const assignerMap = Object.fromEntries(assignerRows.map((u) => [u.id, u.name]));

  // Add isOverdue flag; overdue = active task whose dueDate has passed
  const myTasks: MyWorkTask[] = rawTasks
    .map((t) => ({
      id:              t.id,
      title:           t.title,
      priority:        t.priority as MyWorkTask["priority"],
      status:          t.status as MyWorkTask["status"],
      dueDate:         t.dueDate,
      progressPercent: t.progressPercent,
      assignedByName:  assignerMap[t.assignedBy] ?? null,
      planItemTitle:   t.planItemTitle ?? null,
      meetingTitle:    t.meetingTitle ?? null,
      isOverdue:       t.dueDate !== null && t.dueDate < today,
    }))
    .sort((a, b) => {
      // Overdue tasks first
      if (a.isOverdue !== b.isOverdue) return a.isOverdue ? -1 : 1;
      // Higher priority first
      const pa = PRIORITY_WEIGHT[a.priority];
      const pb = PRIORITY_WEIGHT[b.priority];
      if (pa !== pb) return pb - pa;
      // Earlier due date first; tasks without due date go last
      if (a.dueDate && b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      if (a.dueDate) return -1;
      if (b.dueDate) return 1;
      return 0;
    });

  // Merge owner + collaborator items; owner role takes precedence on duplicates
  const planItemMap = new Map<string, MyWorkPlanItem>();
  for (const item of ownerItems) {
    planItemMap.set(item.id, { ...item, role: "owner" as const });
  }
  for (const item of collabItems) {
    if (!planItemMap.has(item.id)) {
      planItemMap.set(item.id, { ...item, role: "collaborator" as const });
    }
  }

  return {
    tasks:                myTasks,
    planItems:            Array.from(planItemMap.values()),
    unreadNotifications,
  };
}
