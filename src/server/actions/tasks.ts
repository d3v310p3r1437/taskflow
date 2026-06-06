"use server";

import { revalidatePath } from "next/cache";
import { eq, desc, and, inArray, ne, or, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { tasks, taskProgress, users, orgUnits, planItems, plans, meetings, userOrgUnits, evaluations, permissions, rolePermissions, userRoles } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId, requireSession, getMyPermissions } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import {
  taskCreateSchema,
  taskUpdateSchema,
  changeTaskStatusSchema,
  addTaskProgressSchema,
} from "@/lib/validators/tasks";
import { evaluationFormSchema } from "@/lib/validators/evaluations";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────

export type TaskRow = {
  id: string;
  organizationId: string;
  orgUnitId: string | null;
  planItemId: string | null;
  parentTaskId: string | null;
  parentTaskTitle: string | null;
  meetingId: string | null;
  meetingTitle: string | null;
  title: string;
  description: string | null;
  assignedTo: string | null;
  assignedBy: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "todo" | "in_progress" | "review" | "done" | "cancelled";
  dueDate: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  progressPercent: number;
  awaitingEvaluation: boolean;
  createdAt: Date;
  updatedAt: Date;
  assigneeName: string | null;
  assigneeAvatar: string | null;
  assignedByName: string | null;
  planItemTitle: string | null;
  orgUnitName: string | null;
  allSubTasksDone: boolean;
  childCount: number;
  evaluationScore: string | null;
  evaluationMaxScore: string | null;
};

export type MeetingTasksRow = TaskRow & { lastProgressNote: string | null; meetingDate: string | null };

export type SubTaskRow = {
  id: string;
  title: string;
  status: "todo" | "in_progress" | "review" | "done" | "cancelled";
  priority: "low" | "medium" | "high" | "urgent";
  progressPercent: number;
  assignedTo: string | null;
  assigneeName: string | null;
  assigneeAvatar: string | null;
  dueDate: string | null;
  lastProgressNote: string | null;
  lastProgressAt: Date | null;
  lastProgressReporterName: string | null;
};

export type TaskProgressRow = {
  id: string;
  taskId: string;
  reportedBy: string;
  progressPercent: number;
  note: string | null;
  reportedAt: Date;
  reporterName: string | null;
  reporterAvatar: string | null;
};

// Status transition matrix
const ALLOWED_TRANSITIONS: Record<string, string[]> = {
  todo:        ["in_progress", "cancelled"],
  in_progress: ["review", "done", "cancelled"],
  review:      ["in_progress", "done", "cancelled"],
  done:        [],
  cancelled:   [],
};

const STATUS_LABEL: Record<string, string> = {
  todo:        "Хийгдээгүй",
  in_progress: "Хийгдэж байна",
  review:      "Хянагдаж байна",
  done:        "Дууссан",
  cancelled:   "Цуцлагдсан",
};

// ── Helpers ───────────────────────────────────────────────────

/** Collect all descendant task IDs from a flat list (BFS). */
function collectDescendants(
  allTasks: { id: string; parentTaskId: string | null }[],
  rootId: string
): Set<string> {
  const result = new Set<string>();
  const queue = [rootId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const t of allTasks) {
      if (t.parentTaskId === cur) {
        result.add(t.id);
        queue.push(t.id);
      }
    }
  }
  return result;
}

/**
 * Walk up the ancestor chain from childTaskId, recalculating each ancestor's
 * progressPercent as the average of its non-cancelled children.
 * Skips cancelled and done ancestors (their progress is finalized).
 * Stops when there are no active children left to average (all cancelled).
 */
async function recalcAncestorProgress(childTaskId: string): Promise<string[]> {
  const updatedIds: string[] = [];
  let id: string = childTaskId;
  for (let depth = 0; depth < 20; depth++) {
    const [row] = await db
      .select({ parentTaskId: tasks.parentTaskId })
      .from(tasks)
      .where(eq(tasks.id, id))
      .limit(1);
    if (!row?.parentTaskId) break;

    const parentId = row.parentTaskId;

    const [parent] = await db
      .select({ status: tasks.status })
      .from(tasks)
      .where(eq(tasks.id, parentId))
      .limit(1);

    // Don't modify finalized parents
    if (!parent || parent.status === "cancelled" || parent.status === "done") break;

    const children = await db
      .select({ progressPercent: tasks.progressPercent, status: tasks.status })
      .from(tasks)
      .where(and(eq(tasks.parentTaskId, parentId), ne(tasks.status, "cancelled")));

    // If all children are cancelled, leave parent's progress unchanged
    if (children.length === 0) break;

    const avg = Math.round(
      children.reduce((sum, c) => sum + c.progressPercent, 0) / children.length
    );

    // Auto-advance parent status: todo → in_progress when any child is active
    const anyStarted = children.some((c) => c.status !== "todo");
    if (parent.status === "todo" && anyStarted) {
      await db
        .update(tasks)
        .set({ progressPercent: avg, status: "in_progress", updatedAt: new Date() })
        .where(eq(tasks.id, parentId));
    } else {
      await db
        .update(tasks)
        .set({ progressPercent: avg, updatedAt: new Date() })
        .where(eq(tasks.id, parentId));
    }

    updatedIds.push(parentId);
    id = parentId;
  }
  return updatedIds;
}

async function getTaskScoped(taskId: string) {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  const [row] = await db
    .select({
      id: tasks.id,
      organizationId: tasks.organizationId,
      assignedTo: tasks.assignedTo,
      status: tasks.status,
      startedAt: tasks.startedAt,
    })
    .from(tasks)
    .where(eq(tasks.id, taskId))
    .limit(1);

  if (!row) return null;
  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (row.organizationId !== orgId) return null;
  }
  return { task: row, session, superAdmin };
}

/** Find active user IDs in an org that hold a given permission key. */
async function getUsersWithPermission(organizationId: string, permKey: string): Promise<string[]> {
  const rows = await db
    .select({ userId: userRoles.userId })
    .from(userRoles)
    .innerJoin(rolePermissions, eq(rolePermissions.roleId, userRoles.roleId))
    .innerJoin(permissions, eq(permissions.id, rolePermissions.permissionId))
    .innerJoin(users, eq(users.id, userRoles.userId))
    .where(
      and(
        eq(permissions.key, permKey),
        eq(users.organizationId, organizationId),
        eq(users.isActive, true),
      )
    );
  return [...new Set(rows.map((r) => r.userId))];
}

// ── Read ──────────────────────────────────────────────────────

export async function getTasks() {
  const session = await requirePermission("tasks:list");
  const userId = session.user.id;

  const [superAdmin, myPerms] = await Promise.all([
    isSuperAdmin(userId),
    getMyPermissions(),
  ]);
  const orgId = superAdmin ? null : await getSessionOrgId();

  // ── Determine scope filter based on role ─────────────────────
  let scopeFilter: ReturnType<typeof and> | undefined;

  if (!superAdmin && orgId) {
    const isAdmin = myPerms.includes("*") || myPerms.includes("tasks:update");

    if (isAdmin) {
      // Org admin: all tasks in their org
      scopeFilter = eq(tasks.organizationId, orgId);
    } else {
      // Check if user is a unit manager
      const managedUnitRows = await db
        .select({ orgUnitId: userOrgUnits.orgUnitId })
        .from(userOrgUnits)
        .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isManager, true)));

      const managedUnitIds = managedUnitRows.map((r) => r.orgUnitId);
      let unitMemberIds: string[] = [];

      if (managedUnitIds.length > 0) {
        const memberRows = await db
          .select({ userId: userOrgUnits.userId })
          .from(userOrgUnits)
          .where(inArray(userOrgUnits.orgUnitId, managedUnitIds));
        unitMemberIds = [...new Set(memberRows.map((r) => r.userId))];
      }

      // Find group parent IDs where the visible assignees have child tasks
      const visibleAssigneeIds = managedUnitIds.length > 0
        ? [...new Set([userId, ...unitMemberIds])]
        : [userId];

      const parentIdRows = await db
        .select({ parentTaskId: tasks.parentTaskId })
        .from(tasks)
        .where(and(
          eq(tasks.organizationId, orgId),
          inArray(tasks.assignedTo, visibleAssigneeIds),
          isNotNull(tasks.parentTaskId),
        ));
      const parentTaskIds = [...new Set(
        parentIdRows.map((r) => r.parentTaskId).filter((id): id is string => id !== null),
      )];

      if (managedUnitIds.length > 0) {
        scopeFilter = and(
          eq(tasks.organizationId, orgId),
          or(
            eq(tasks.assignedBy, userId),
            unitMemberIds.length > 0 ? inArray(tasks.assignedTo, unitMemberIds) : undefined,
            parentTaskIds.length > 0 ? inArray(tasks.id, parentTaskIds) : undefined,
          ),
        );
      } else {
        scopeFilter = and(
          eq(tasks.organizationId, orgId),
          or(
            eq(tasks.assignedTo, userId),
            eq(tasks.assignedBy, userId),
            parentTaskIds.length > 0 ? inArray(tasks.id, parentTaskIds) : undefined,
          ),
        );
      }
    }
  }
  // superAdmin: scopeFilter stays undefined → no org filter applied

  // ── Main query ────────────────────────────────────────────────
  const rows = await db
    .select({
      id: tasks.id,
      organizationId: tasks.organizationId,
      orgUnitId: tasks.orgUnitId,
      planItemId: tasks.planItemId,
      parentTaskId: tasks.parentTaskId,
      meetingId: tasks.meetingId,
      title: tasks.title,
      description: tasks.description,
      assignedTo: tasks.assignedTo,
      assignedBy: tasks.assignedBy,
      priority: tasks.priority,
      status: tasks.status,
      dueDate: tasks.dueDate,
      startedAt: tasks.startedAt,
      completedAt: tasks.completedAt,
      progressPercent: tasks.progressPercent,
      awaitingEvaluation: tasks.awaitingEvaluation,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      planItemTitle:      planItems.title,
      orgUnitName:        orgUnits.name,
      meetingTitle:       meetings.title,
      evaluationScore:    evaluations.score,
      evaluationMaxScore: evaluations.maxScore,
    })
    .from(tasks)
    .leftJoin(planItems, eq(tasks.planItemId, planItems.id))
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .leftJoin(meetings, eq(tasks.meetingId, meetings.id))
    .leftJoin(
      evaluations,
      and(
        eq(evaluations.targetType, "task"),
        eq(evaluations.targetId, tasks.id),
        eq(evaluations.evaluationType, "manager"),
      ),
    )
    .where(scopeFilter ? and(scopeFilter, isNull(tasks.meetingId)) : isNull(tasks.meetingId))
    .orderBy(desc(tasks.createdAt));

  if (rows.length === 0) return [];

  // ── User lookup ───────────────────────────────────────────────
  const rawIds = [
    ...rows.map((r) => r.assignedTo),
    ...rows.map((r) => r.assignedBy),
  ];
  const userIds = [...new Set(rawIds.filter((id): id is string => id !== null))];
  const allUsers = userIds.length > 0
    ? await db
        .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
        .from(users)
        .where(inArray(users.id, userIds))
    : [];
  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u]));

  // ── Child counts for all tasks (any task with subtasks is a parent) ───────────────────────
  const allTaskIds = rows.map((r) => r.id);
  let childCountMap: Record<string, number> = {};
  if (allTaskIds.length > 0) {
    const countRows = await db
      .select({
        parentId: tasks.parentTaskId,
        count: sql<number>`count(*)::int`,
      })
      .from(tasks)
      .where(inArray(tasks.parentTaskId, allTaskIds))
      .groupBy(tasks.parentTaskId);
    childCountMap = Object.fromEntries(
      countRows.map((r) => [r.parentId!, r.count]),
    );
  }

  return rows.map((row) => ({
    ...row,
    parentTaskTitle: null,
    allSubTasksDone: false,
    childCount:     childCountMap[row.id] ?? 0,
    assigneeName:   row.assignedTo ? (userMap[row.assignedTo]?.name ?? null) : null,
    assigneeAvatar: row.assignedTo ? (userMap[row.assignedTo]?.avatarUrl ?? null) : null,
    assignedByName: userMap[row.assignedBy]?.name ?? null,
  })) as TaskRow[];
}

export async function getMeetingTasks(): Promise<MeetingTasksRow[]> {
  const session = await requirePermission("tasks:list");
  const userId = session.user.id;

  const [superAdmin, myPerms] = await Promise.all([
    isSuperAdmin(userId),
    getMyPermissions(),
  ]);
  const orgId = superAdmin ? null : await getSessionOrgId();

  let scopeFilter: ReturnType<typeof and> | undefined;

  if (!superAdmin && orgId) {
    const isAdmin = myPerms.includes("*") || myPerms.includes("tasks:update");

    if (isAdmin) {
      scopeFilter = eq(tasks.organizationId, orgId);
    } else {
      const managedUnitRows = await db
        .select({ orgUnitId: userOrgUnits.orgUnitId })
        .from(userOrgUnits)
        .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isManager, true)));

      const managedUnitIds = managedUnitRows.map((r) => r.orgUnitId);
      let unitMemberIds: string[] = [];

      if (managedUnitIds.length > 0) {
        const memberRows = await db
          .select({ userId: userOrgUnits.userId })
          .from(userOrgUnits)
          .where(inArray(userOrgUnits.orgUnitId, managedUnitIds));
        unitMemberIds = [...new Set(memberRows.map((r) => r.userId))];
      }

      const visibleAssigneeIds = managedUnitIds.length > 0
        ? [...new Set([userId, ...unitMemberIds])]
        : [userId];

      const parentIdRows = await db
        .select({ parentTaskId: tasks.parentTaskId })
        .from(tasks)
        .where(and(
          eq(tasks.organizationId, orgId),
          isNotNull(tasks.meetingId),
          inArray(tasks.assignedTo, visibleAssigneeIds),
          isNotNull(tasks.parentTaskId),
        ));
      const parentTaskIds = [...new Set(
        parentIdRows.map((r) => r.parentTaskId).filter((id): id is string => id !== null),
      )];

      if (managedUnitIds.length > 0) {
        scopeFilter = and(
          eq(tasks.organizationId, orgId),
          or(
            eq(tasks.assignedBy, userId),
            unitMemberIds.length > 0 ? inArray(tasks.assignedTo, unitMemberIds) : undefined,
            parentTaskIds.length > 0 ? inArray(tasks.id, parentTaskIds) : undefined,
          ),
        );
      } else {
        scopeFilter = and(
          eq(tasks.organizationId, orgId),
          or(
            eq(tasks.assignedTo, userId),
            eq(tasks.assignedBy, userId),
            parentTaskIds.length > 0 ? inArray(tasks.id, parentTaskIds) : undefined,
          ),
        );
      }
    }
  }

  const rows = await db
    .select({
      id:                 tasks.id,
      organizationId:     tasks.organizationId,
      orgUnitId:          tasks.orgUnitId,
      planItemId:         tasks.planItemId,
      parentTaskId:       tasks.parentTaskId,
      meetingId:          tasks.meetingId,
      title:              tasks.title,
      description:        tasks.description,
      assignedTo:         tasks.assignedTo,
      assignedBy:         tasks.assignedBy,
      priority:           tasks.priority,
      status:             tasks.status,
      dueDate:            tasks.dueDate,
      startedAt:          tasks.startedAt,
      completedAt:        tasks.completedAt,
      progressPercent:    tasks.progressPercent,
      awaitingEvaluation: tasks.awaitingEvaluation,
      createdAt:          tasks.createdAt,
      updatedAt:          tasks.updatedAt,
      planItemTitle:      planItems.title,
      orgUnitName:        orgUnits.name,
      meetingTitle:       meetings.title,
      meetingDate:        meetings.meetingDate,
      evaluationScore:    evaluations.score,
      evaluationMaxScore: evaluations.maxScore,
    })
    .from(tasks)
    .leftJoin(planItems, eq(tasks.planItemId, planItems.id))
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .leftJoin(meetings, eq(tasks.meetingId, meetings.id))
    .leftJoin(
      evaluations,
      and(
        eq(evaluations.targetType, "task"),
        eq(evaluations.targetId, tasks.id),
        eq(evaluations.evaluationType, "manager"),
      ),
    )
    .where(scopeFilter ? and(scopeFilter, isNotNull(tasks.meetingId)) : isNotNull(tasks.meetingId))
    .orderBy(meetings.meetingDate, tasks.createdAt);

  if (rows.length === 0) return [];

  const rawIds = [
    ...rows.map((r) => r.assignedTo),
    ...rows.map((r) => r.assignedBy),
  ];
  const userIds = [...new Set(rawIds.filter((id): id is string => id !== null))];
  const allUsers = userIds.length > 0
    ? await db
        .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
        .from(users)
        .where(inArray(users.id, userIds))
    : [];
  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u]));

  // Delegate subtask = parent has a real assignee (manager → specialist hand-off).
  // These are hidden from the list; their progress bubbles up to the parent row.
  const assignedToByTaskId = new Map(rows.map((r) => [r.id, r.assignedTo]));
  const delegateSet = new Set<string>();
  for (const row of rows) {
    if (row.parentTaskId !== null) {
      const parentAssignedTo = assignedToByTaskId.get(row.parentTaskId);
      if (parentAssignedTo !== undefined && parentAssignedTo !== null) {
        delegateSet.add(row.id);
      }
    }
  }

  // Visible child count excludes delegates so group-parent detection stays accurate.
  const visibleChildCountMap: Record<string, number> = {};
  for (const row of rows) {
    if (row.parentTaskId && !delegateSet.has(row.id)) {
      visibleChildCountMap[row.parentTaskId] = (visibleChildCountMap[row.parentTaskId] ?? 0) + 1;
    }
  }

  const visibleRows = rows.filter((r) => !delegateSet.has(r.id));

  // Fetch progress for visible leaf tasks AND delegates (to bubble delegate notes up).
  const visibleLeafSet = new Set(
    visibleRows
      .filter((r) => (visibleChildCountMap[r.id] ?? 0) === 0 && r.assignedTo !== null)
      .map((r) => r.id),
  );
  const delegateIds = [...delegateSet];
  const progressTargetIds = [...new Set([...visibleLeafSet, ...delegateIds])];

  const ownProgressMap  = new Map<string, string>();
  const delegateProgressByTask = new Map<string, { note: string; at: Date }>();

  if (progressTargetIds.length > 0) {
    const progRows = await db
      .select({ taskId: taskProgress.taskId, note: taskProgress.note, reportedAt: taskProgress.reportedAt })
      .from(taskProgress)
      .where(and(inArray(taskProgress.taskId, progressTargetIds), isNotNull(taskProgress.note)))
      .orderBy(desc(taskProgress.reportedAt));
    for (const p of progRows) {
      if (!p.note) continue;
      if (visibleLeafSet.has(p.taskId) && !ownProgressMap.has(p.taskId)) {
        ownProgressMap.set(p.taskId, p.note);
      }
      if (delegateSet.has(p.taskId) && !delegateProgressByTask.has(p.taskId)) {
        delegateProgressByTask.set(p.taskId, { note: p.note, at: p.reportedAt });
      }
    }
  }

  // Among multiple delegates per parent, keep the most recently written note.
  const bestDelegateForParent = new Map<string, string>();
  const bestDelegateAtForParent = new Map<string, Date>();
  for (const row of rows) {
    if (!delegateSet.has(row.id) || !row.parentTaskId) continue;
    const entry = delegateProgressByTask.get(row.id);
    if (!entry) continue;
    const existingAt = bestDelegateAtForParent.get(row.parentTaskId);
    if (!existingAt || entry.at > existingAt) {
      bestDelegateForParent.set(row.parentTaskId, entry.note);
      bestDelegateAtForParent.set(row.parentTaskId, entry.at);
    }
  }

  const baseList = visibleRows.map((row) => {
    const visibleChildCount = visibleChildCountMap[row.id] ?? 0;
    return {
      ...row,
      parentTaskTitle:  null,
      allSubTasksDone:  false,
      childCount:       visibleChildCount,
      assigneeName:     row.assignedTo ? (userMap[row.assignedTo]?.name ?? null) : null,
      assigneeAvatar:   row.assignedTo ? (userMap[row.assignedTo]?.avatarUrl ?? null) : null,
      assignedByName:   userMap[row.assignedBy]?.name ?? null,
      lastProgressNote: bestDelegateForParent.get(row.id) ?? ownProgressMap.get(row.id) ?? null,
    };
  }) as MeetingTasksRow[];

  // Group parents: bubble up any child's lastProgressNote (delegates already bubbled above).
  for (let i = 0; i < baseList.length; i++) {
    const t = baseList[i];
    if (t.childCount === 0 || t.lastProgressNote) continue;
    for (const child of baseList) {
      if (child.parentTaskId !== t.id || !child.lastProgressNote) continue;
      baseList[i] = { ...t, lastProgressNote: child.lastProgressNote };
      break;
    }
  }

  return baseList;
}

export async function getTaskById(id: string): Promise<TaskRow | null> {
  const scoped = await getTaskScoped(id);
  if (!scoped) return null;

  const [row] = await db
    .select({
      id: tasks.id,
      organizationId: tasks.organizationId,
      orgUnitId: tasks.orgUnitId,
      planItemId: tasks.planItemId,
      parentTaskId: tasks.parentTaskId,
      meetingId: tasks.meetingId,
      title: tasks.title,
      description: tasks.description,
      assignedTo: tasks.assignedTo,
      assignedBy: tasks.assignedBy,
      priority: tasks.priority,
      status: tasks.status,
      dueDate: tasks.dueDate,
      startedAt: tasks.startedAt,
      completedAt: tasks.completedAt,
      progressPercent: tasks.progressPercent,
      awaitingEvaluation: tasks.awaitingEvaluation,
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      planItemTitle: planItems.title,
      orgUnitName: orgUnits.name,
      meetingTitle: meetings.title,
    })
    .from(tasks)
    .leftJoin(planItems, eq(tasks.planItemId, planItems.id))
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .leftJoin(meetings, eq(tasks.meetingId, meetings.id))
    .where(eq(tasks.id, id))
    .limit(1);

  if (!row) return null;

  const userIdsToFetch = [...new Set([row.assignedBy, ...(row.assignedTo ? [row.assignedTo] : [])])];

  const [allUsers, subTaskStatuses, parentInfo] = await Promise.all([
    db
      .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
      .from(users)
      .where(inArray(users.id, userIdsToFetch)),

    db
      .select({ status: tasks.status })
      .from(tasks)
      .where(eq(tasks.parentTaskId, id)),

    row.parentTaskId
      ? db
          .select({ title: tasks.title })
          .from(tasks)
          .where(eq(tasks.id, row.parentTaskId))
          .limit(1)
      : Promise.resolve([] as { title: string }[]),
  ]);

  const childCountRows = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(tasks)
    .where(eq(tasks.parentTaskId, id));
  const childCount = childCountRows[0]?.count ?? 0;

  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u]));
  const nonCancelledSubs = subTaskStatuses.filter((s) => s.status !== "cancelled");
  const allSubTasksDone =
    nonCancelledSubs.length > 0 && nonCancelledSubs.every((s) => s.status === "done");

  return {
    ...row,
    parentTaskTitle:    parentInfo[0]?.title ?? null,
    allSubTasksDone,
    childCount,
    assigneeName:       row.assignedTo ? (userMap[row.assignedTo]?.name ?? null) : null,
    assigneeAvatar:     row.assignedTo ? (userMap[row.assignedTo]?.avatarUrl ?? null) : null,
    assignedByName:     userMap[row.assignedBy]?.name ?? null,
    evaluationScore:    null,
    evaluationMaxScore: null,
  } as TaskRow;
}

export async function getSubTasks(parentId: string): Promise<SubTaskRow[]> {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  const [parentTask] = await db
    .select({ organizationId: tasks.organizationId })
    .from(tasks)
    .where(eq(tasks.id, parentId))
    .limit(1);
  if (!parentTask) return [];

  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (parentTask.organizationId !== orgId) return [];
  }

  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      status: tasks.status,
      priority: tasks.priority,
      progressPercent: tasks.progressPercent,
      assignedTo: tasks.assignedTo,
      dueDate: tasks.dueDate,
    })
    .from(tasks)
    .where(eq(tasks.parentTaskId, parentId))
    .orderBy(tasks.createdAt);

  if (rows.length === 0) return [];

  const assigneeIds = [
    ...new Set(rows.map((r) => r.assignedTo).filter((id): id is string => id !== null)),
  ];
  const assignees =
    assigneeIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
          .from(users)
          .where(inArray(users.id, assigneeIds))
      : [];

  const assigneeMap = Object.fromEntries(assignees.map((u) => [u.id, u]));

  // Fetch latest task_progress per subtask
  const subTaskIds = rows.map((r) => r.id);
  const progressRows =
    subTaskIds.length > 0
      ? await db
          .select({
            taskId:     taskProgress.taskId,
            note:       taskProgress.note,
            reportedAt: taskProgress.reportedAt,
            reportedBy: taskProgress.reportedBy,
          })
          .from(taskProgress)
          .where(inArray(taskProgress.taskId, subTaskIds))
          .orderBy(desc(taskProgress.reportedAt))
      : [];

  // Pick latest entry per task
  const latestProgressMap = new Map<string, typeof progressRows[0]>();
  for (const p of progressRows) {
    if (!latestProgressMap.has(p.taskId)) latestProgressMap.set(p.taskId, p);
  }

  // Fetch reporter names
  const reporterIds = [...new Set(
    [...latestProgressMap.values()].map((p) => p.reportedBy),
  )];
  const reporters =
    reporterIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, reporterIds))
      : [];
  const reporterMap = Object.fromEntries(reporters.map((u) => [u.id, u.name]));

  return rows.map((row) => {
    const lp = latestProgressMap.get(row.id) ?? null;
    return {
      ...row,
      assigneeName:             row.assignedTo ? (assigneeMap[row.assignedTo]?.name ?? null) : null,
      assigneeAvatar:           row.assignedTo ? (assigneeMap[row.assignedTo]?.avatarUrl ?? null) : null,
      lastProgressNote:         lp?.note ?? null,
      lastProgressAt:           lp?.reportedAt ?? null,
      lastProgressReporterName: lp ? (reporterMap[lp.reportedBy] ?? null) : null,
    };
  });
}

export async function getTaskProgress(taskId: string): Promise<TaskProgressRow[]> {
  await requirePermission("tasks:list");

  const rows = await db
    .select({
      id: taskProgress.id,
      taskId: taskProgress.taskId,
      reportedBy: taskProgress.reportedBy,
      progressPercent: taskProgress.progressPercent,
      note: taskProgress.note,
      reportedAt: taskProgress.reportedAt,
    })
    .from(taskProgress)
    .where(eq(taskProgress.taskId, taskId))
    .orderBy(desc(taskProgress.reportedAt));

  if (rows.length === 0) return [];

  const reporterIds = [...new Set(rows.map((r) => r.reportedBy))];
  const reporters = await db
    .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(inArray(users.id, reporterIds));

  const reporterMap = Object.fromEntries(reporters.map((u) => [u.id, u]));

  return rows.map((row) => ({
    ...row,
    reporterName: reporterMap[row.reportedBy]?.name ?? null,
    reporterAvatar: reporterMap[row.reportedBy]?.avatarUrl ?? null,
  }));
}

/** Active users in the current org for assignment dropdowns, with primary org unit. */
export async function getTaskOrgUsers() {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  return db
    .select({
      id: users.id,
      name: users.name,
      avatarUrl: users.avatarUrl,
      primaryOrgUnitId: userOrgUnits.orgUnitId,
    })
    .from(users)
    .leftJoin(
      userOrgUnits,
      and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true))
    )
    .where(
      orgId
        ? and(eq(users.organizationId, orgId), eq(users.isActive, true))
        : eq(users.isActive, true)
    )
    .orderBy(users.name);
}

/** Server-side: resolve a user's primary org unit id (ignores client input). */
async function resolveAssigneeOrgUnit(userId: string): Promise<string | null> {
  const [row] = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)))
    .limit(1);
  return row?.orgUnitId ?? null;
}

/** Org units for dropdowns. */
export async function getTaskOrgUnits() {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  return db
    .select({ id: orgUnits.id, name: orgUnits.name })
    .from(orgUnits)
    .where(
      orgId
        ? and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true))
        : eq(orgUnits.isActive, true)
    )
    .orderBy(orgUnits.name);
}

/** Plan items from active plans for linking tasks. */
export async function getTaskPlanItems() {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  return db
    .select({
      id: planItems.id,
      title: planItems.title,
      planTitle: plans.title,
    })
    .from(planItems)
    .innerJoin(plans, eq(planItems.planId, plans.id))
    .where(
      orgId
        ? and(eq(plans.organizationId, orgId), eq(plans.status, "active"))
        : eq(plans.status, "active")
    )
    .orderBy(plans.title, planItems.title);
}

/**
 * Non-cancelled tasks in the org for the parent-task dropdown.
 * Excludes `excludeId` (the task being edited, to prevent self-parenting).
 */
export async function getTaskParentOptions(excludeId?: string) {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  return db
    .select({ id: tasks.id, title: tasks.title })
    .from(tasks)
    .where(
      and(
        orgId ? eq(tasks.organizationId, orgId) : undefined,
        ne(tasks.status, "cancelled"),
        excludeId ? ne(tasks.id, excludeId) : undefined,
      )
    )
    .orderBy(tasks.title);
}

// ── Create ────────────────────────────────────────────────────

export async function createTask(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("tasks:create");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = superAdmin
      ? ((formData.get("organizationId") as string) ?? (await getSessionOrgId()))
      : await getSessionOrgId();

    const raw = {
      title:          formData.get("title") as string,
      description:    (formData.get("description") as string) || undefined,
      assignedTo:     formData.get("assignedTo") as string,
      orgUnitId:      formData.get("orgUnitId") || "",
      planItemId:     formData.get("planItemId") || "",
      parentTaskId:   formData.get("parentTaskId") || "",
      priority:       (formData.get("priority") as string) || "medium",
      status:         (formData.get("status") as string) || "todo",
      dueDate:        (formData.get("dueDate") as string) || "",
      organizationId: orgId,
      assignedBy:     session.user.id,
    };

    const parsed = taskCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;

    // Always derive org unit from the assignee's primary unit — never trust client input
    const resolvedOrgUnitId = await resolveAssigneeOrgUnit(d.assignedTo);

    // Validate parentTaskId belongs to same org; inherit meetingId
    let inheritedMeetingId: string | null = null;
    if (d.parentTaskId) {
      const [parentTask] = await db
        .select({ organizationId: tasks.organizationId, meetingId: tasks.meetingId })
        .from(tasks)
        .where(eq(tasks.id, d.parentTaskId))
        .limit(1);
      if (!parentTask || parentTask.organizationId !== d.organizationId) {
        return { ok: false, error: "Эцэг даалгавар энэ байгууллагад харьяалагддаггүй." };
      }
      inheritedMeetingId = parentTask.meetingId ?? null;
    }

    const [created] = await db
      .insert(tasks)
      .values({
        organizationId: d.organizationId,
        orgUnitId:      resolvedOrgUnitId,
        planItemId:     d.planItemId ?? null,
        parentTaskId:   d.parentTaskId ?? null,
        meetingId:      inheritedMeetingId,
        title:          d.title,
        description:    d.description || null,
        assignedTo:     d.assignedTo,
        assignedBy:     d.assignedBy,
        priority:       d.priority,
        status:         d.status,
        dueDate:        d.dueDate ?? null,
      })
      .returning({ id: tasks.id });

    // Recalculate parent's progress to include this new subtask
    if (d.parentTaskId) {
      await recalcAncestorProgress(created.id);
    }

    await logAudit({
      organizationId: d.organizationId,
      userId:         session.user.id,
      action:         "task.create",
      entityType:     "task",
      entityId:       created.id,
      metadata:       { title: d.title, assignedTo: d.assignedTo, parentTaskId: d.parentTaskId ?? null },
    });

    await notify({
      organizationId: d.organizationId,
      userId:         d.assignedTo,
      actorId:        session.user.id,
      type:           "task_assigned",
      title:          "Шинэ даалгавар хуваарилагдлаа",
      body:           `«${d.title}» даалгавар танд хуваарилагдлаа.`,
      link:           `/tasks/${created.id}`,
    });

    revalidatePath("/tasks");
    if (d.parentTaskId) revalidatePath(`/tasks/${d.parentTaskId}`);
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Update ────────────────────────────────────────────────────

export async function updateTask(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("tasks:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [current] = await db
      .select({ organizationId: tasks.organizationId, status: tasks.status })
      .from(tasks)
      .where(eq(tasks.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Даалгавар олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ даалгаврыг засах эрх байхгүй." };
      }
    }

    if (current.status === "done" || current.status === "cancelled") {
      return { ok: false, error: "Дууссан эсвэл цуцлагдсан даалгаврыг засах боломжгүй." };
    }

    const raw = {
      title:        formData.get("title") as string,
      description:  (formData.get("description") as string) || undefined,
      assignedTo:   formData.get("assignedTo") as string,
      orgUnitId:    formData.get("orgUnitId") || "",
      planItemId:   formData.get("planItemId") || "",
      parentTaskId: formData.get("parentTaskId") || "",
      priority:     formData.get("priority") as string,
      status:       formData.get("status") as string,
      dueDate:      (formData.get("dueDate") as string) || "",
    };

    const parsed = taskUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;

    // Always derive org unit from the assignee's primary unit — never trust client input
    const resolvedOrgUnitId = await resolveAssigneeOrgUnit(d.assignedTo);

    // Circular reference checks
    if (d.parentTaskId) {
      if (d.parentTaskId === id) {
        return { ok: false, error: "Даалгавар өөрийгөө эцэг болгож болохгүй." };
      }

      const allOrgTasks = await db
        .select({ id: tasks.id, parentTaskId: tasks.parentTaskId })
        .from(tasks)
        .where(eq(tasks.organizationId, current.organizationId));

      const descendants = collectDescendants(allOrgTasks, id);
      if (descendants.has(d.parentTaskId)) {
        return { ok: false, error: "Удмын даалгаврыг эцэг болгож болохгүй." };
      }

      const [parentTask] = await db
        .select({ organizationId: tasks.organizationId })
        .from(tasks)
        .where(eq(tasks.id, d.parentTaskId))
        .limit(1);
      if (!parentTask || parentTask.organizationId !== current.organizationId) {
        return { ok: false, error: "Эцэг даалгавар энэ байгууллагад харьяалагддаггүй." };
      }
    }

    await db
      .update(tasks)
      .set({
        orgUnitId:    resolvedOrgUnitId,
        planItemId:   d.planItemId ?? null,
        parentTaskId: d.parentTaskId ?? null,
        title:        d.title,
        description:  d.description || null,
        assignedTo:   d.assignedTo,
        priority:     d.priority,
        status:       d.status,
        dueDate:      d.dueDate ?? null,
        updatedAt:    new Date(),
      })
      .where(eq(tasks.id, id));

    // Recalculate new parent chain after potential parentTaskId change
    await recalcAncestorProgress(id);

    revalidatePath("/tasks");
    revalidatePath(`/tasks/${id}`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Delete ────────────────────────────────────────────────────

export async function deleteTask(id: string): Promise<ActionResult> {
  try {
    await requirePermission("tasks:delete");

    const [current] = await db
      .select({ organizationId: tasks.organizationId })
      .from(tasks)
      .where(eq(tasks.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Даалгавар олдсонгүй." };

    const [childCheck] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.parentTaskId, id))
      .limit(1);
    if (childCheck) {
      return {
        ok: false,
        error: "Дэд үүрэгтэй даалгаврыг устгах боломжгүй. Эхлээд дэд үүрэгүүдийг устга эсвэл цуцал.",
      };
    }

    await db.delete(evaluations).where(
      and(eq(evaluations.targetType, "task"), eq(evaluations.targetId, id))
    );
    await db.delete(tasks).where(eq(tasks.id, id));

    await logAudit({
      organizationId: current.organizationId,
      userId:         (await requireSession()).user.id,
      action:         "task.delete",
      entityType:     "task",
      entityId:       id,
      metadata:       {},
    });

    revalidatePath("/tasks");
    revalidatePath("/meeting-tasks");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Change Status ─────────────────────────────────────────────

export async function changeTaskStatus(
  taskId: string,
  newStatus: "todo" | "in_progress" | "review" | "done" | "cancelled",
  note?: string
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const superAdmin = await isSuperAdmin(session.user.id);

    const parsed = changeTaskStatusSchema.safeParse({ taskId, status: newStatus });
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл." };
    }

    const [current] = await db
      .select({
        organizationId:  tasks.organizationId,
        assignedTo:      tasks.assignedTo,
        assignedBy:      tasks.assignedBy,
        meetingId:       tasks.meetingId,
        title:           tasks.title,
        status:          tasks.status,
        startedAt:       tasks.startedAt,
        progressPercent: tasks.progressPercent,
      })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);
    if (!current) return { ok: false, error: "Даалгавар олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ даалгаврын статусыг өөрчлөх эрх байхгүй." };
      }
    }

    const isSelf       = current.assignedTo === session.user.id;
    const isAssignedBy = current.assignedBy === session.user.id;

    // Permission matrix:
    // - cancelled: assignee (isSelf) or tasks:delete
    // - review (submit): assignee (isSelf) or tasks:update
    // - review → done/in_progress (approve/reject): assigner (isAssignedBy) or tasks:update
    // - all others: tasks:update
    if (newStatus === "cancelled") {
      if (!isSelf && !superAdmin) await requirePermission("tasks:delete");
    } else if (newStatus === "review") {
      if (!isSelf && !superAdmin) await requirePermission("tasks:update");
    } else if (current.status === "review" && (newStatus === "done" || newStatus === "in_progress")) {
      if (!isAssignedBy && !superAdmin) await requirePermission("tasks:update");
    } else {
      if (!superAdmin) await requirePermission("tasks:update");
    }

    const allowed = ALLOWED_TRANSITIONS[current.status] ?? [];
    if (!allowed.includes(newStatus)) {
      return {
        ok: false,
        error: `"${STATUS_LABEL[current.status]}" төлвөөс "${STATUS_LABEL[newStatus]}" руу шилжих боломжгүй.`,
      };
    }

    const now = new Date();
    const updates: Partial<typeof tasks.$inferInsert> = {
      status:    newStatus,
      updatedAt: now,
    };

    if (newStatus === "in_progress" && !current.startedAt) {
      updates.startedAt = now;
    }
    if (newStatus === "done") {
      updates.completedAt = now;
      if (current.meetingId && current.assignedTo) {
        updates.awaitingEvaluation = true;
      }
    }

    await db.update(tasks).set(updates).where(eq(tasks.id, taskId));

    // When rejecting (review → in_progress), save optional note in progress history
    if (current.status === "review" && newStatus === "in_progress" && note?.trim()) {
      await db.insert(taskProgress).values({
        taskId:          taskId,
        reportedBy:      session.user.id,
        progressPercent: current.progressPercent,
        note:            `[Буцаасан] ${note.trim()}`,
      });
    }

    // Cascade-cancel all non-terminal descendants when cancelling
    if (newStatus === "cancelled") {
      const allOrgTasks = await db
        .select({ id: tasks.id, parentTaskId: tasks.parentTaskId })
        .from(tasks)
        .where(eq(tasks.organizationId, current.organizationId));

      const descendants = collectDescendants(allOrgTasks, taskId);
      if (descendants.size > 0) {
        await db
          .update(tasks)
          .set({ status: "cancelled", updatedAt: now })
          .where(
            and(
              inArray(tasks.id, [...descendants]),
              inArray(tasks.status, ["todo", "in_progress", "review"])
            )
          );
      }
    }

    // Recalculate ancestors and revalidate all updated ancestor pages
    const updatedAncestorIds = await recalcAncestorProgress(taskId);

    await logAudit({
      organizationId: current.organizationId,
      userId:         session.user.id,
      action:         "task.status",
      entityType:     "task",
      entityId:       taskId,
      metadata:       { from: current.status, to: newStatus, note: note ?? null },
    });

    // Context-specific notifications
    if (newStatus === "review") {
      // Assignee submitted for review → notify assigner
      if (current.assignedBy !== session.user.id) {
        void notify({
          organizationId: current.organizationId,
          userId:         current.assignedBy,
          actorId:        session.user.id,
          type:           "task_status_changed",
          title:          "Үүрэг хянуулахаар ирлээ",
          body:           `"${current.title}" үүрэг хянуулахаар ирлээ.`,
          link:           `/tasks/${taskId}`,
        });
      }
    } else if (current.status === "review" && newStatus === "done") {
      // Assigner approved → notify assignee
      if (current.assignedTo && current.assignedTo !== session.user.id) {
        void notify({
          organizationId: current.organizationId,
          userId:         current.assignedTo,
          actorId:        session.user.id,
          type:           "task_status_changed",
          title:          "Үүрэг батлагдлаа",
          body:           `"${current.title}" үүрэг батлагдлаа.`,
          link:           `/tasks/${taskId}`,
        });
      }
    } else if (current.status === "review" && newStatus === "in_progress") {
      // Assigner rejected → notify assignee
      if (current.assignedTo && current.assignedTo !== session.user.id) {
        void notify({
          organizationId: current.organizationId,
          userId:         current.assignedTo,
          actorId:        session.user.id,
          type:           "task_status_changed",
          title:          "Үүрэг буцаагдлаа",
          body:           note?.trim()
            ? `"${current.title}" үүрэг буцаагдлаа. Шалтгаан: ${note.trim()}`
            : `"${current.title}" үүрэг буцаагдлаа.`,
          link:           `/tasks/${taskId}`,
        });
      }
    } else if (current.assignedBy !== session.user.id) {
      // Other transitions → notify assigner (skip self-notification)
      void notify({
        organizationId: current.organizationId,
        userId:         current.assignedBy,
        actorId:        session.user.id,
        type:           "task_status_changed",
        title:          "Даалгаврын статус өөрчлөгдлөө",
        body:           `"${current.title}" даалгаврын статус "${STATUS_LABEL[newStatus]}" болж өөрчлөгдлөө.`,
        link:           `/tasks/${taskId}`,
      });
    }

    // Meeting task done → notify evaluators
    if (newStatus === "done" && current.meetingId && current.assignedTo) {
      const evaluatorIds = await getUsersWithPermission(current.organizationId, "tasks:evaluate");
      for (const evaluatorId of evaluatorIds) {
        void notify({
          organizationId: current.organizationId,
          userId:         evaluatorId,
          actorId:        session.user.id,
          type:           "task_awaiting_evaluation",
          title:          "Үүрэг үнэлгээ хүлээж байна",
          body:           `"${current.title}" шуурхай үүрэг дууссан. Үнэлгээ өгнө үү.`,
          link:           `/tasks/${taskId}`,
        });
      }
    }

    revalidatePath("/tasks");
    revalidatePath(`/tasks/${taskId}`);
    for (const ancestorId of updatedAncestorIds) {
      revalidatePath(`/tasks/${ancestorId}`);
    }
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Add Progress ──────────────────────────────────────────────

export async function addTaskProgress(
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requireSession();
    const superAdmin = await isSuperAdmin(session.user.id);

    const raw = {
      taskId:          formData.get("taskId") as string,
      progressPercent: formData.get("progressPercent"),
      note:            (formData.get("note") as string) || undefined,
    };

    const parsed = addTaskProgressSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;

    const [task] = await db
      .select({
        organizationId: tasks.organizationId,
        assignedTo:     tasks.assignedTo,
        assignedBy:     tasks.assignedBy,
        title:          tasks.title,
        status:         tasks.status,
      })
      .from(tasks)
      .where(eq(tasks.id, d.taskId))
      .limit(1);
    if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (task.organizationId !== orgId) {
        return { ok: false, error: "Энэ даалгаврын явцыг тайлагнах эрх байхгүй." };
      }
    }

    // Group parent tasks (assigned_to = null) get progress auto-calculated from children
    if (!task.assignedTo) {
      return { ok: false, error: "Бүлгийн үүрэгт шууд явц нэмэх боломжгүй. Дэд үүрэгт явц бүртгэнэ үү." };
    }

    const isSelf = task.assignedTo === session.user.id;
    if (!isSelf && !superAdmin) {
      await requirePermission("tasks:progress");
    }

    if (task.status === "done" || task.status === "cancelled") {
      return { ok: false, error: "Дууссан эсвэл цуцлагдсан даалгаварт явц нэмэх боломжгүй." };
    }

    await db.insert(taskProgress).values({
      taskId:          d.taskId,
      reportedBy:      session.user.id,
      progressPercent: d.progressPercent,
      note:            d.note || null,
    });

    const statusUpdate: Partial<typeof tasks.$inferInsert> = {
      progressPercent: d.progressPercent,
      updatedAt:       new Date(),
    };
    if (task.status === "todo" && d.progressPercent > 0) {
      statusUpdate.status = "in_progress";
      statusUpdate.startedAt = new Date();
    }

    await db.update(tasks).set(statusUpdate).where(eq(tasks.id, d.taskId));

    // Propagate progress up the ancestor chain, revalidate each updated ancestor
    const updatedAncestorIds = await recalcAncestorProgress(d.taskId);

    await logAudit({
      organizationId: task.organizationId,
      userId:         session.user.id,
      action:         "task.progress",
      entityType:     "task",
      entityId:       d.taskId,
      metadata:       { progressPercent: d.progressPercent },
    });

    // Notify assigner when assignee reports progress (skip self-notification)
    if (task.assignedBy !== session.user.id) {
      void notify({
        organizationId: task.organizationId,
        userId:         task.assignedBy,
        actorId:        session.user.id,
        type:           "task_progress_reported",
        title:          "Даалгаврын явц шинэчлэгдлээ",
        body:           `"${task.title}" даалгаварт ${d.progressPercent}% явц тайлагналаа.`,
        link:           `/tasks/${d.taskId}`,
      });
    }

    revalidatePath(`/tasks/${d.taskId}`);
    for (const ancestorId of updatedAncestorIds) {
      revalidatePath(`/tasks/${ancestorId}`);
    }
    revalidatePath("/tasks");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Task Evaluation ───────────────────────────────────────────

export type TaskEvaluationRow = {
  id: string;
  score: string;
  maxScore: string;
  scorePercentage: string;
  comment: string | null;
  status: "draft" | "final";
  evaluatorId: string;
  evaluatorName: string | null;
  evaluatedAt: Date;
};

export async function getTaskEvaluation(taskId: string): Promise<TaskEvaluationRow | null> {
  await requirePermission("tasks:list");

  const [row] = await db
    .select({
      id:              evaluations.id,
      score:           evaluations.score,
      maxScore:        evaluations.maxScore,
      scorePercentage: evaluations.scorePercentage,
      comment:         evaluations.comment,
      status:          evaluations.status,
      evaluatorId:     evaluations.evaluatorId,
      evaluatedAt:     evaluations.evaluatedAt,
    })
    .from(evaluations)
    .where(
      and(
        eq(evaluations.targetType, "task"),
        eq(evaluations.targetId, taskId),
        eq(evaluations.evaluationType, "manager"),
      )
    )
    .limit(1);

  if (!row) return null;

  const [evaluator] = await db
    .select({ name: users.name })
    .from(users)
    .where(eq(users.id, row.evaluatorId))
    .limit(1);

  return {
    ...row,
    status: row.status as "draft" | "final",
    evaluatorName: evaluator?.name ?? null,
  };
}

export async function evaluateTask(
  taskId: string,
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("tasks:evaluate");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [task] = await db
      .select({
        organizationId:     tasks.organizationId,
        assignedTo:         tasks.assignedTo,
        meetingId:          tasks.meetingId,
        title:              tasks.title,
        status:             tasks.status,
        awaitingEvaluation: tasks.awaitingEvaluation,
      })
      .from(tasks)
      .where(eq(tasks.id, taskId))
      .limit(1);

    if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };

    if (!task.meetingId || !task.assignedTo) {
      return { ok: false, error: "Зөвхөн хурлын шуурхай үүрэгт үнэлгээ өгч болно." };
    }
    if (task.status !== "done") {
      return { ok: false, error: "Зөвхөн дууссан үүрэгт үнэлгээ өгч болно." };
    }
    if (task.assignedTo === session.user.id) {
      return { ok: false, error: "Өөрийн гүйцэтгэсэн үүрэгт үнэлгээ өгч болохгүй." };
    }

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (task.organizationId !== orgId) {
        return { ok: false, error: "Энэ үүрэгт үнэлгээ өгөх эрх байхгүй." };
      }
    }

    const raw = {
      score:    formData.get("score"),
      maxScore: formData.get("maxScore"),
      comment:  (formData.get("comment") as string) || "",
    };

    const parsed = evaluationFormSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;
    const maxS = d.maxScore;
    const scorePercentage = maxS === 0
      ? "0"
      : String(Math.min(100, Math.round((d.score / maxS) * 100 * 100) / 100));

    const [existing] = await db
      .select({ id: evaluations.id, status: evaluations.status })
      .from(evaluations)
      .where(
        and(
          eq(evaluations.targetType, "task"),
          eq(evaluations.targetId, taskId),
          eq(evaluations.evaluationType, "manager"),
        )
      )
      .limit(1);

    if (existing?.status === "final") {
      return { ok: false, error: "Дүгнэлт болгосон үнэлгээг засах боломжгүй." };
    }

    const now = new Date();
    let evalId: string;

    if (existing) {
      await db
        .update(evaluations)
        .set({
          evaluatorId:     session.user.id,
          score:           String(d.score),
          maxScore:        String(d.maxScore),
          scorePercentage,
          comment:         d.comment || null,
          evaluatedAt:     now,
          updatedAt:       now,
        })
        .where(eq(evaluations.id, existing.id));
      evalId = existing.id;
    } else {
      const [created] = await db
        .insert(evaluations)
        .values({
          organizationId:  task.organizationId,
          targetType:      "task",
          targetId:        taskId,
          evaluatorId:     session.user.id,
          evaluationType:  "manager",
          score:           String(d.score),
          maxScore:        String(d.maxScore),
          scorePercentage,
          comment:         d.comment || null,
          status:          "draft",
        })
        .returning({ id: evaluations.id });
      evalId = created.id;
    }

    // Clear the awaiting flag now that evaluation exists
    await db
      .update(tasks)
      .set({ awaitingEvaluation: false, updatedAt: now })
      .where(eq(tasks.id, taskId));

    await logAudit({
      organizationId: task.organizationId,
      userId:         session.user.id,
      action:         existing ? "evaluation.update" : "evaluation.create",
      entityType:     "evaluation",
      entityId:       evalId,
      metadata:       { targetType: "task", targetId: taskId, score: d.score, maxScore: d.maxScore },
    });

    void notify({
      organizationId: task.organizationId,
      userId:         task.assignedTo,
      actorId:        session.user.id,
      type:           "evaluation_received",
      title:          "Таны үүрэгт үнэлгээ өгөгдлөө",
      body:           `"${task.title}" үүрэгт үнэлгээ өгсөн. Оноо: ${d.score}/${d.maxScore}.`,
      link:           `/tasks/${taskId}`,
    });

    revalidatePath(`/tasks/${taskId}`);
    revalidatePath("/tasks");
    return { ok: true, data: { id: evalId } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
