"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { eq, and, inArray, ne, desc, lte, gt, lt } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import {
  tasks,
  taskActions,
  taskExtensionRequests,
  users,
  userOrgUnits,
  orgUnits,
  positions,
  employeeProfiles,
} from "@/db/schema";
import {
  requirePermission,
  requireSession,
  isSuperAdmin,
  getMyPermissions,
  getSessionOrgId,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { activeProfileFilter } from "@/lib/leave-guard";
import { privateStorage } from "@/lib/storage";
import {
  createTasksSchema,
  submitTaskSchema,
  returnTaskSchema,
  closeTaskSchema,
  cancelTaskSchema,
  requestExtensionSchema,
  reviewExtensionSchema,
} from "@/lib/validators/tasks";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import type { TaskPriority, TaskStatus, ExtensionRequestStatus } from "@/db/schema/tasks";
import { writeAuditLog } from "@/lib/audit";

// ── Helpers ──────────────────────────────────────────────────

/** Collect all descendant unit IDs (inclusive of roots) via one DB query + JS BFS. */
export async function collectDescendantUnitIds(
  orgId: string,
  rootIds: string[]
): Promise<string[]> {
  const allUnits = await db
    .select({ id: orgUnits.id, parentId: orgUnits.parentId })
    .from(orgUnits)
    .where(eq(orgUnits.organizationId, orgId));

  const childMap = new Map<string, string[]>();
  for (const u of allUnits) {
    if (u.parentId) {
      if (!childMap.has(u.parentId)) childMap.set(u.parentId, []);
      childMap.get(u.parentId)!.push(u.id);
    }
  }

  const result = new Set<string>();
  const queue = [...rootIds];
  while (queue.length > 0) {
    const id = queue.shift()!;
    if (result.has(id)) continue;
    result.add(id);
    for (const child of childMap.get(id) ?? []) queue.push(child);
  }
  return [...result];
}

type AssignerScope =
  | { type: "wide" }
  | { type: "unit"; unitIds: string[] }
  | { type: "none" };

async function resolveAssignerScope(
  userId: string,
  orgId: string
): Promise<AssignerScope> {
  if (await isSuperAdmin(userId)) return { type: "wide" };

  const perms = await getMyPermissions();
  // org-admin indicator: has organizations:update (only org-admin has this outside super-admin)
  if (perms.includes("organizations:update")) return { type: "wide" };

  const [primary] = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)))
    .limit(1);

  if (!primary) return { type: "none" };

  const unitIds = await collectDescendantUnitIds(orgId, [primary.orgUnitId]);
  return { type: "unit", unitIds };
}

// ── Read ─────────────────────────────────────────────────────

export type AssignableUser = {
  id: string;
  lastName: string;
  firstName: string;
  unitId: string | null;
  unitName: string | null;
  positionName: string | null;
};

export type AssignableUsersResult =
  | { scope: "wide" | "unit"; users: AssignableUser[] }
  | { scope: "none"; users: [] };

export async function getAssignableUsers(): Promise<AssignableUsersResult> {
  const session = await requirePermission("tasks:assign");
  const orgId = await getSessionOrgId();

  const scope = await resolveAssignerScope(session.user.id, orgId);

  if (scope.type === "none") return { scope: "none", users: [] };

  const activeProfile = activeProfileFilter;
  const baseCondition =
    scope.type === "wide"
      ? and(eq(users.organizationId, orgId), eq(users.isActive, true), ne(users.id, session.user.id), activeProfile)
      : and(
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
          ne(users.id, session.user.id),
          inArray(userOrgUnits.orgUnitId, scope.unitIds),
          activeProfile,
        );

  const rawRows = await db
    .selectDistinctOn([users.id], {
      id:             users.id,
      lastName:       users.lastName,
      firstName:      users.firstName,
      unitId:         orgUnits.id,
      unitName:       orgUnits.name,
      positionName:   positions.name,
      unitOrderIndex: orgUnits.orderIndex,
      posSortOrder:   positions.sortOrder,
    })
    .from(users)
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(orgUnits,     eq(userOrgUnits.orgUnitId, orgUnits.id))
    .leftJoin(positions,    eq(userOrgUnits.positionId, positions.id))
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .where(baseCondition as ReturnType<typeof and>)
    .orderBy(users.id);

  const sorted = rawRows
    .sort((a, b) => {
      const uA = a.unitOrderIndex ?? Infinity;
      const uB = b.unitOrderIndex ?? Infinity;
      if (uA !== uB) return uA - uB;
      const pA = a.posSortOrder ?? Infinity;
      const pB = b.posSortOrder ?? Infinity;
      if (pA !== pB) return pA - pB;
      return a.lastName.localeCompare(b.lastName, "mn") || a.firstName.localeCompare(b.firstName, "mn");
    })
    .map(({ id, lastName, firstName, unitId, unitName, positionName }) => ({
      id, lastName, firstName, unitId, unitName, positionName,
    }));

  return { scope: scope.type, users: sorted };
}

export type MyTask = {
  id: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  priority: TaskPriority;
  status: TaskStatus;
  starRating: number | null;
  assignerLastName: string;
  assignerFirstName: string;
  createdAt: Date;
};

export async function getMyTasks(): Promise<MyTask[]> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const assigner = alias(users, "assigner");

  const rows = await db
    .select({
      id:                tasks.id,
      title:             tasks.title,
      description:       tasks.description,
      dueDate:           tasks.dueDate,
      priority:          tasks.priority,
      status:            tasks.status,
      starRating:        tasks.starRating,
      assignerLastName:  assigner.lastName,
      assignerFirstName: assigner.firstName,
      createdAt:         tasks.createdAt,
    })
    .from(tasks)
    .innerJoin(assigner, eq(assigner.id, tasks.assignedBy))
    .where(and(eq(tasks.assignedTo, session.user.id), eq(tasks.organizationId, orgId)))
    .orderBy(desc(tasks.createdAt));

  return rows as MyTask[];
}

export type BatchTask = {
  taskId: string;
  assigneeId: string;
  assigneeLastName: string;
  assigneeFirstName: string;
  unitName: string | null;
  status: TaskStatus;
  starRating: number | null;
  closedAt: Date | null;
};

export type AssignedBatch = {
  batchId: string;
  title: string;
  priority: TaskPriority;
  dueDate: Date | null;
  createdAt: Date;
  tasks: BatchTask[];
};

export async function getAssignedByMe(): Promise<AssignedBatch[]> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const assignee = alias(users, "assignee");

  const rows = await db
    .select({
      taskId:            tasks.id,
      batchId:           tasks.batchId,
      title:             tasks.title,
      priority:          tasks.priority,
      dueDate:           tasks.dueDate,
      createdAt:         tasks.createdAt,
      status:            tasks.status,
      starRating:        tasks.starRating,
      closedAt:          tasks.closedAt,
      assigneeId:        tasks.assignedTo,
      assigneeLastName:  assignee.lastName,
      assigneeFirstName: assignee.firstName,
      unitName:          orgUnits.name,
    })
    .from(tasks)
    .innerJoin(assignee, eq(assignee.id, tasks.assignedTo))
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .where(and(eq(tasks.assignedBy, session.user.id), eq(tasks.organizationId, orgId)))
    .orderBy(desc(tasks.createdAt));

  // Group by batchId (preserve insertion order = newest first)
  const batchMap = new Map<string, AssignedBatch>();
  for (const row of rows) {
    if (!batchMap.has(row.batchId)) {
      batchMap.set(row.batchId, {
        batchId:  row.batchId,
        title:    row.title,
        priority: row.priority as TaskPriority,
        dueDate:  row.dueDate,
        createdAt: row.createdAt,
        tasks:    [],
      });
    }
    batchMap.get(row.batchId)!.tasks.push({
      taskId:            row.taskId,
      assigneeId:        row.assigneeId,
      assigneeLastName:  row.assigneeLastName,
      assigneeFirstName: row.assigneeFirstName,
      unitName:          row.unitName ?? null,
      status:            row.status as TaskStatus,
      starRating:        row.starRating ?? null,
      closedAt:          row.closedAt ?? null,
    });
  }

  return [...batchMap.values()];
}

export type UnitTask = {
  id: string;
  title: string;
  priority: TaskPriority;
  status: TaskStatus;
  dueDate: Date | null;
  starRating: number | null;
  closedAt: Date | null;
  orgUnitId: string | null;
  unitName: string | null;
  assignerLastName: string;
  assignerFirstName: string;
  assigneeId: string;
  assigneeLastName: string;
  assigneeFirstName: string;
  createdAt: Date;
};

export type GetUnitTasksResult = { tasks: UnitTask[]; isWide: boolean };

export async function getUnitTasks(): Promise<GetUnitTasksResult> {
  const session = await requirePermission("tasks:assign");
  const orgId = await getSessionOrgId();

  const scope = await resolveAssignerScope(session.user.id, orgId);
  if (scope.type === "none") return { tasks: [], isWide: false };

  const assigner = alias(users, "assigner");
  const assignee = alias(users, "assignee");

  const condition =
    scope.type === "wide"
      ? eq(tasks.organizationId, orgId)
      : and(
          eq(tasks.organizationId, orgId),
          inArray(tasks.orgUnitId, scope.unitIds)
        );

  const rows = await db
    .select({
      id:                tasks.id,
      title:             tasks.title,
      priority:          tasks.priority,
      status:            tasks.status,
      dueDate:           tasks.dueDate,
      starRating:        tasks.starRating,
      closedAt:          tasks.closedAt,
      orgUnitId:         tasks.orgUnitId,
      unitName:          orgUnits.name,
      assignerLastName:  assigner.lastName,
      assignerFirstName: assigner.firstName,
      assigneeId:        tasks.assignedTo,
      assigneeLastName:  assignee.lastName,
      assigneeFirstName: assignee.firstName,
      createdAt:         tasks.createdAt,
    })
    .from(tasks)
    .innerJoin(assigner, eq(assigner.id, tasks.assignedBy))
    .innerJoin(assignee, eq(assignee.id, tasks.assignedTo))
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .where(condition as ReturnType<typeof and>)
    .orderBy(desc(tasks.createdAt));

  return { tasks: rows as UnitTask[], isWide: scope.type === "wide" };
}

export type TaskDetail = {
  id: string;
  batchId: string;
  title: string;
  description: string | null;
  dueDate: Date | null;
  priority: TaskPriority;
  status: TaskStatus;
  attachmentUrl: string | null;
  starRating: number | null;
  closedAt: Date | null;
  createdAt: Date;
  assignedBy: string;
  assignedTo: string;
  assignerLastName: string;
  assignerFirstName: string;
  assigneeLastName: string;
  assigneeFirstName: string;
  unitName: string | null;
  actions: {
    id: string;
    actorLastName: string;
    actorFirstName: string;
    actionType: string;
    note: string | null;
    attachmentUrl: string | null;
    createdAt: Date;
  }[];
};

export async function getTaskById(
  taskId: string
): Promise<TaskDetail | null> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const [row] = await db
    .select({
      id:               tasks.id,
      batchId:          tasks.batchId,
      title:            tasks.title,
      description:      tasks.description,
      dueDate:          tasks.dueDate,
      priority:         tasks.priority,
      status:           tasks.status,
      attachmentUrl:    tasks.attachmentUrl,
      starRating:       tasks.starRating,
      closedAt:         tasks.closedAt,
      createdAt:        tasks.createdAt,
      assignedBy:       tasks.assignedBy,
      assignedTo:       tasks.assignedTo,
      unitName:         orgUnits.name,
    })
    .from(tasks)
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!row) return null;

  // Access check: must be assignee, assigner, or have tasks:assign in same org
  const uid = session.user.id;
  const isParty = row.assignedBy === uid || row.assignedTo === uid;
  if (!isParty) {
    const perms = await getMyPermissions();
    const canSeeAll = perms.includes("*") || perms.includes("tasks:assign");
    if (!canSeeAll) return null;
  }

  // Fetch assigner + assignee names
  const [assignerRow, assigneeRow] = await Promise.all([
    db.select({ lastName: users.lastName, firstName: users.firstName }).from(users).where(eq(users.id, row.assignedBy)).limit(1),
    db.select({ lastName: users.lastName, firstName: users.firstName }).from(users).where(eq(users.id, row.assignedTo)).limit(1),
  ]);

  // Fetch timeline
  const actor = alias(users, "actor");
  const actionRows = await db
    .select({
      id:             taskActions.id,
      actorLastName:  actor.lastName,
      actorFirstName: actor.firstName,
      actionType:     taskActions.actionType,
      note:           taskActions.note,
      attachmentUrl:  taskActions.attachmentUrl,
      createdAt:      taskActions.createdAt,
    })
    .from(taskActions)
    .innerJoin(actor, eq(actor.id, taskActions.actorId))
    .where(eq(taskActions.taskId, taskId))
    .orderBy(taskActions.createdAt);

  return {
    ...row,
    priority:         row.priority as TaskPriority,
    status:           row.status as TaskStatus,
    assignerLastName:  assignerRow[0]?.lastName ?? "",
    assignerFirstName: assignerRow[0]?.firstName ?? "",
    assigneeLastName:  assigneeRow[0]?.lastName ?? "",
    assigneeFirstName: assigneeRow[0]?.firstName ?? "",
    actions:          actionRows,
  };
}

// ── File upload ──────────────────────────────────────────────

const TASK_ALLOWED_TYPES = [
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
];

export async function uploadTaskFile(
  formData: FormData
): Promise<ActionResult<{ url: string }>> {
  try {
    await requirePermission("tasks:assign");
    const orgId = await getSessionOrgId();

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна" };
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой" };
    if (!TASK_ALLOWED_TYPES.includes(file.type)) {
      return { ok: false, error: "PDF, зураг (JPG/PNG/WebP), Word болон Excel файл зөвшөөрнө" };
    }

    const { url } = await privateStorage.uploadFile(file, `tasks/${orgId}`);
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа" };
  }
}

// ── Mutations ────────────────────────────────────────────────

export async function createTasks(
  formData: unknown
): Promise<ActionResult<{ batchId: string; count: number }>> {
  const session = await requirePermission("tasks:assign");
  const orgId = await getSessionOrgId();

  const parsed = createTasksSchema.safeParse(formData);
  if (!parsed.success) {
    return { ok: false, error: "Оролтын утга буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { title, dueDate, priority, assigneeIds, attachmentUrl } = parsed.data;

  if (assigneeIds.includes(session.user.id)) {
    return { ok: false, error: "Өөртөө даалгавар өгөх боломжгүй." };
  }

  // Verify all assignees belong to org, are active, and not on leave
  const validAssignees = await db
    .select({
      id:     users.id,
      unitId: userOrgUnits.orgUnitId,
    })
    .from(users)
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .where(
      and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        inArray(users.id, assigneeIds),
        activeProfileFilter,
      )
    );

  const validIds = new Set(validAssignees.map((u) => u.id));
  const invalidIds = assigneeIds.filter((id) => !validIds.has(id));
  if (invalidIds.length > 0) {
    const namedInvalids = await db
      .select({ lastName: users.lastName, firstName: users.firstName })
      .from(users)
      .where(and(eq(users.organizationId, orgId), inArray(users.id, invalidIds)));
    const names = namedInvalids
      .map((u) => `${u.lastName ?? ""} ${u.firstName ?? ""}`.trim())
      .filter(Boolean)
      .join(", ");
    return {
      ok: false,
      error: names
        ? `Дараах хүн(нүүд) идэвхгүй эсвэл чөлөөтэй байна: ${names}`
        : "Зарим хүн энэ байгууллагад харьяалагддаггүй, идэвхгүй, эсвэл чөлөөтэй байна.",
    };
  }

  // Verify scope: assignees must be within assigner's scope
  const scope = await resolveAssignerScope(session.user.id, orgId);
  if (scope.type === "none") {
    return { ok: false, error: "Танд нэгж тодорхойлогдоогүй тул даалгавар өгөх боломжгүй." };
  }
  if (scope.type === "unit") {
    const scopeSet = new Set(scope.unitIds);
    const outOfScope = validAssignees.filter((u) => u.unitId && !scopeSet.has(u.unitId));
    if (outOfScope.length > 0) {
      return { ok: false, error: "Зарим хүн таны нэгжийн хамрах хүрээнд ороогүй байна." };
    }
  }

  const batchId = randomUUID();
  const parsedDue = dueDate ? new Date(dueDate) : null;
  const cleanUrl = attachmentUrl || null;

  const inserted = await db.transaction(async (tx) => {
    const newTasks = validAssignees.map((assignee) => ({
      organizationId: orgId,
      batchId,
      title,
      dueDate:     parsedDue,
      priority,
      status:      "new" as const,
      assignedBy:  session.user.id,
      assignedTo:  assignee.id,
      orgUnitId:   assignee.unitId ?? null,
      attachmentUrl: cleanUrl,
    }));

    const rows = await tx.insert(tasks).values(newTasks).returning({ id: tasks.id, assignedTo: tasks.assignedTo });

    await tx.insert(taskActions).values(
      rows.map((t) => ({
        taskId:     t.id,
        actorId:    session.user.id,
        actionType: "created" as const,
      }))
    );

    return rows;
  });

  for (const t of inserted) {
    void notify({
      organizationId: orgId,
      userId:   t.assignedTo,
      actorId:  session.user.id,
      type:     "task_assigned",
      title:    "Шинэ даалгавар",
      body:     (actor) => `[${actor}] танд "${title}" даалгавар өглөө.`,
      link:     `/tasks/${t.id}`,
    });
  }

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.created",
    summary: `"${title}" даалгавар ${validAssignees.length} хүнд хуваарилагдлаа`,
    metadata: { batchId, count: validAssignees.length },
  });
  revalidatePath("/tasks/assigned");
  return { ok: true, data: { batchId, count: validAssignees.length } };
}

// ── Submission file upload (for assignees) ───────────────────

export async function uploadSubmissionFile(
  formData: FormData
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireSession();
    const orgId = await getSessionOrgId();

    const file = formData.get("file") as File | null;
    if (!file || file.size === 0) return { ok: false, error: "Файл сонгоогүй байна" };
    if (file.size > 5 * 1024 * 1024) return { ok: false, error: "Файлын хэмжээ 5MB-аас хэтрэхгүй байх ёстой" };
    if (!TASK_ALLOWED_TYPES.includes(file.type)) {
      return { ok: false, error: "PDF, зураг (JPG/PNG/WebP), Word болон Excel файл зөвшөөрнө" };
    }

    const { url } = await privateStorage.uploadFile(file, `tasks/${orgId}`);
    return { ok: true, data: { url } };
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа" };
  }
}

// ── Task lifecycle mutations ─────────────────────────────────

export async function startTask(taskId: string): Promise<ActionResult<void>> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const [task] = await db
    .select({ assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  if (task.assignedTo !== session.user.id) return { ok: false, error: "Зөвхөн авагч эхлүүлж болно." };
  if (task.status !== "new") return { ok: false, error: "Зөвхөн шинэ статустай даалгаврыг эхлүүлж болно." };

  await db.transaction(async (tx) => {
    await tx.update(tasks).set({ status: "in_progress", updatedAt: new Date() }).where(eq(tasks.id, taskId));
    await tx.insert(taskActions).values({ taskId, actorId: session.user.id, actionType: "started" });
  });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.started",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгавар эхэллээ`,
  });
  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks/my");
  revalidatePath("/tasks/unit");
  return { ok: true, data: undefined };
}

export async function submitTask(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const parsed = submitTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Оролт буруу байна." };

  const { taskId, note, attachmentUrl } = parsed.data;

  const [task] = await db
    .select({ assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  if (task.assignedTo !== session.user.id) return { ok: false, error: "Зөвхөн авагч биелэлт илгээж болно." };
  if (!["new", "in_progress", "returned"].includes(task.status)) {
    return { ok: false, error: "Одоогийн статусаас биелэлт илгээх боломжгүй." };
  }

  const cleanUrl = attachmentUrl || null;

  await db.transaction(async (tx) => {
    await tx.update(tasks).set({ status: "submitted", updatedAt: new Date() }).where(eq(tasks.id, taskId));
    await tx.insert(taskActions).values({
      taskId,
      actorId:       session.user.id,
      actionType:    "submitted",
      note,
      attachmentUrl: cleanUrl,
    });
  });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.submitted",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгаварт биелэлт илгээгдлээ`,
  });
  void notify({
    organizationId: orgId,
    userId:   task.assignedBy,
    actorId:  session.user.id,
    type:     "task_submitted",
    title:    "Биелэлт илгээгдлээ",
    body:     (actor) => `[${actor}] "${task.title}" даалгаварт биелэлт илгээлээ.`,
    link:     `/tasks/${taskId}`,
  });

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks/my");
  revalidatePath("/tasks/assigned");
  revalidatePath("/tasks/unit");
  return { ok: true, data: undefined };
}

export async function returnTask(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const parsed = returnTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Оролт буруу байна." };

  const { taskId, note } = parsed.data;

  const [task] = await db
    .select({ assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  if (task.assignedBy !== session.user.id) return { ok: false, error: "Зөвхөн өгөгч буцааж болно." };
  if (task.status !== "submitted") return { ok: false, error: "Зөвхөн илгээсэн даалгаврыг буцааж болно." };

  await db.transaction(async (tx) => {
    await tx.update(tasks).set({ status: "returned", updatedAt: new Date() }).where(eq(tasks.id, taskId));
    await tx.insert(taskActions).values({ taskId, actorId: session.user.id, actionType: "returned", note });
  });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.returned",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгавар буцаагдлаа`,
  });
  void notify({
    organizationId: orgId,
    userId:   task.assignedTo,
    actorId:  session.user.id,
    type:     "task_returned",
    title:    "Даалгавар буцаагдлаа",
    body:     (actor) => `[${actor}] таны биелэлтийг буцааж "${task.title}" даалгаварыг засахыг хүслээ.`,
    link:     `/tasks/${taskId}`,
  });

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks/my");
  revalidatePath("/tasks/assigned");
  revalidatePath("/tasks/unit");
  return { ok: true, data: undefined };
}

export async function closeTask(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const parsed = closeTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Оролт буруу байна." };

  const { taskId, starRating, note } = parsed.data;

  const [task] = await db
    .select({ assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  if (task.assignedBy !== session.user.id) return { ok: false, error: "Зөвхөн өгөгч хааж болно." };
  if (task.status !== "submitted") return { ok: false, error: "Зөвхөн илгээсэн даалгаврыг хааж болно." };

  const cleanNote = note || null;
  const now = new Date();

  await db.transaction(async (tx) => {
    await tx
      .update(tasks)
      .set({ status: "closed", starRating, closedAt: now, updatedAt: now })
      .where(eq(tasks.id, taskId));
    await tx.insert(taskActions).values({
      taskId,
      actorId:    session.user.id,
      actionType: "closed",
      note:       cleanNote,
    });
  });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.closed",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгавар ${starRating}★ оноогоор хаагдлаа`,
    metadata: { starRating },
  });
  void notify({
    organizationId: orgId,
    userId:   task.assignedTo,
    actorId:  session.user.id,
    type:     "task_closed",
    title:    "Даалгавар хаагдлаа",
    body:     (actor) => `[${actor}] таны "${task.title}" даалгаврыг ${"★".repeat(starRating)} одоор үнэлж хааллаа.`,
    link:     `/tasks/${taskId}`,
  });

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks/my");
  revalidatePath("/tasks/assigned");
  revalidatePath("/tasks/unit");
  return { ok: true, data: undefined };
}

export async function cancelTask(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const parsed = cancelTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Оролт буруу байна." };

  const { taskId } = parsed.data;

  const [task] = await db
    .select({ assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  if (task.assignedBy !== session.user.id) return { ok: false, error: "Зөвхөн өгөгч цуцалж болно." };
  if (!["new", "in_progress"].includes(task.status)) {
    return { ok: false, error: "Зөвхөн шинэ эсвэл хийгдэж буй даалгаврыг цуцалж болно." };
  }

  await db.transaction(async (tx) => {
    await tx.update(tasks).set({ status: "cancelled", updatedAt: new Date() }).where(eq(tasks.id, taskId));
    await tx.insert(taskActions).values({ taskId, actorId: session.user.id, actionType: "cancelled" });
  });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.cancelled",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгавар цуцлагдлаа`,
  });
  void notify({
    organizationId: orgId,
    userId:   task.assignedTo,
    actorId:  session.user.id,
    type:     "task_cancelled",
    title:    "Даалгавар цуцлагдлаа",
    body:     (actor) => `[${actor}] "${task.title}" даалгаврыг цуцалсан байна.`,
    link:     `/tasks/${taskId}`,
  });

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks/my");
  revalidatePath("/tasks/assigned");
  revalidatePath("/tasks/unit");
  return { ok: true, data: undefined };
}

// ── Due-soon / overdue helpers (called from layout) ──────────

/**
 * Creates "due soon" notifications for tasks due within 24h.
 * Called in layout alongside other parallel queries; errors are swallowed.
 */
export async function checkDueSoonNotifications(
  userId: string,
  orgId: string
): Promise<void> {
  try {
    const now  = new Date();
    const soon = new Date(Date.now() + 24 * 60 * 60 * 1000);

    const dueSoon = await db
      .select({ id: tasks.id, title: tasks.title, assignedBy: tasks.assignedBy, dueDate: tasks.dueDate })
      .from(tasks)
      .where(
        and(
          eq(tasks.assignedTo, userId),
          eq(tasks.organizationId, orgId),
          inArray(tasks.status, ["new", "in_progress", "returned"]),
          eq(tasks.dueWarningSent, false),
          lte(tasks.dueDate, soon),
          gt(tasks.dueDate, now),
        )
      );

    for (const task of dueSoon) {
      const totalMinutes = Math.max(1, Math.ceil((task.dueDate!.getTime() - now.getTime()) / 60_000));
      const h = Math.floor(totalMinutes / 60);
      const m = totalMinutes % 60;
      const timeStr = h > 0 && m > 0 ? `${h} цаг ${m} минут`
                    : h > 0            ? `${h} цаг`
                    :                    `${m} минут`;
      await notify({
        organizationId: orgId,
        userId,
        actorId: task.assignedBy,
        type:    "task_due_soon",
        title:   "Хугацаа дөхж байна",
        body:    `"${task.title}" — ${timeStr} үлдлээ.`,
        link:    `/tasks/${task.id}`,
      });
      await db.update(tasks).set({ dueWarningSent: true }).where(eq(tasks.id, task.id));
    }
  } catch {
    // Never surface to caller
  }
}

export type OverdueTask = { id: string; title: string; dueDate: Date };

/** Returns active tasks that are past their due date. */
export async function getOverdueTasks(
  userId: string,
  orgId: string
): Promise<OverdueTask[]> {
  try {
    const rows = await db
      .select({ id: tasks.id, title: tasks.title, dueDate: tasks.dueDate })
      .from(tasks)
      .where(
        and(
          eq(tasks.assignedTo, userId),
          eq(tasks.organizationId, orgId),
          inArray(tasks.status, ["new", "in_progress", "returned"]),
          lt(tasks.dueDate, new Date()),
        )
      )
      .orderBy(tasks.dueDate);
    return rows.filter((r) => r.dueDate !== null) as OverdueTask[];
  } catch {
    return [];
  }
}

// ── Extension requests ───────────────────────────────────────

export type ExtensionRequest = {
  id: string;
  newDueDate: Date;
  reason: string;
  status: ExtensionRequestStatus;
  requestedBy: string;
  reviewNote: string | null;
  reviewedAt: Date | null;
  createdAt: Date;
};

/** Returns the most recent extension request for a task (any status), or null. */
export async function getLatestExtensionRequest(
  taskId: string
): Promise<ExtensionRequest | null> {
  await requireSession();
  const [row] = await db
    .select()
    .from(taskExtensionRequests)
    .where(eq(taskExtensionRequests.taskId, taskId))
    .orderBy(desc(taskExtensionRequests.createdAt))
    .limit(1);
  if (!row) return null;
  return {
    id:          row.id,
    newDueDate:  row.newDueDate,
    reason:      row.reason,
    status:      row.status as ExtensionRequestStatus,
    requestedBy: row.requestedBy,
    reviewNote:  row.reviewNote,
    reviewedAt:  row.reviewedAt,
    createdAt:   row.createdAt,
  };
}

export async function requestExtension(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession();
  const orgId   = await getSessionOrgId();

  const parsed = requestExtensionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Оролт буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { taskId, newDueDate, reason } = parsed.data;

  const [task] = await db
    .select({ assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  if (task.assignedTo !== session.user.id) return { ok: false, error: "Зөвхөн авагч хугацаа сунгах хүсэлт гаргаж болно." };
  if (!["new", "in_progress", "returned"].includes(task.status)) {
    return { ok: false, error: "Одоогийн статусаас хүсэлт гаргах боломжгүй." };
  }

  const [pending] = await db
    .select({ id: taskExtensionRequests.id })
    .from(taskExtensionRequests)
    .where(and(eq(taskExtensionRequests.taskId, taskId), eq(taskExtensionRequests.status, "pending")))
    .limit(1);
  if (pending) return { ok: false, error: "Аль хэдийн хүлээгдэж буй сунгалтын хүсэлт байна." };

  await db.insert(taskExtensionRequests).values({
    organizationId: orgId,
    taskId,
    requestedBy:    session.user.id,
    newDueDate:     new Date(newDueDate),
    reason,
    status:         "pending",
  });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.extension_requested",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгаварт хугацаа сунгах хүсэлт илгээгдлээ`,
  });
  await notify({
    organizationId: orgId,
    userId:   task.assignedBy,
    actorId:  session.user.id,
    type:     "task_extension_requested",
    title:    "Хугацаа сунгалтын хүсэлт",
    body:     (actor) => `[${actor}] "${task.title}" даалгаварт хугацаа сунгах хүсэлт илгээлээ.`,
    link:     `/tasks/${taskId}`,
  });

  revalidatePath(`/tasks/${taskId}`);
  return { ok: true, data: undefined };
}

export async function reviewExtensionRequest(input: unknown): Promise<ActionResult<void>> {
  const session = await requireSession();
  const orgId   = await getSessionOrgId();

  const parsed = reviewExtensionSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Оролт буруу байна." };
  }

  const { requestId, action, reviewNote } = parsed.data;

  if (action === "rejected" && !reviewNote?.trim()) {
    return { ok: false, error: "Татгалзсан шалтгаан заавал шаардлагатай." };
  }

  const [req] = await db
    .select({
      id:          taskExtensionRequests.id,
      taskId:      taskExtensionRequests.taskId,
      requestedBy: taskExtensionRequests.requestedBy,
      newDueDate:  taskExtensionRequests.newDueDate,
      status:      taskExtensionRequests.status,
    })
    .from(taskExtensionRequests)
    .where(and(eq(taskExtensionRequests.id, requestId), eq(taskExtensionRequests.organizationId, orgId)))
    .limit(1);

  if (!req) return { ok: false, error: "Хүсэлт олдсонгүй." };
  if (req.status !== "pending") return { ok: false, error: "Хүсэлт аль хэдийн шийдвэрлэгдсэн байна." };

  const [task] = await db
    .select({ assignedBy: tasks.assignedBy, assignedTo: tasks.assignedTo, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, req.taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  if (task.assignedBy !== session.user.id) return { ok: false, error: "Зөвхөн өгөгч хүсэлтийг шийдвэрлэж болно." };

  const now = new Date();

  if (action === "approved") {
    if (req.newDueDate <= now) {
      return { ok: false, error: "Хүсэлтэд дурдсан шинэ хугацаа аль хэдийн өнгөрсөн байна. Татгалзана уу." };
    }
    await db.transaction(async (tx) => {
      await tx.update(tasks)
        .set({ dueDate: req.newDueDate, dueWarningSent: false, updatedAt: now })
        .where(eq(tasks.id, req.taskId));
      await tx.update(taskExtensionRequests)
        .set({ status: "approved", reviewedBy: session.user.id, reviewedAt: now, updatedAt: now })
        .where(eq(taskExtensionRequests.id, requestId));
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "task.extension_approved",
      targetType: "task",
      targetId: req.taskId,
      targetLabel: task.title,
      summary: `"${task.title}" даалгаварын хугацаа сунгалт зөвшөөрөгдлөө`,
    });
    void notify({
      organizationId: orgId,
      userId:   task.assignedTo,
      actorId:  session.user.id,
      type:     "task_extension_approved",
      title:    "Хугацаа сунгалт зөвшөөрөгдлөө",
      body:     (actor) => `[${actor}] "${task.title}" даалгаврын хугацаа сунгах хүсэлтийг зөвшөөрлөө.`,
      link:     `/tasks/${req.taskId}`,
    });
  } else {
    await db.transaction(async (tx) => {
      await tx.update(taskExtensionRequests)
        .set({ status: "rejected", reviewedBy: session.user.id, reviewedAt: now, reviewNote: reviewNote || null, updatedAt: now })
        .where(eq(taskExtensionRequests.id, requestId));
    });
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "task.extension_rejected",
      targetType: "task",
      targetId: req.taskId,
      targetLabel: task.title,
      summary: `"${task.title}" даалгаварын хугацаа сунгалт татгалзагдлаа`,
    });
    void notify({
      organizationId: orgId,
      userId:   task.assignedTo,
      actorId:  session.user.id,
      type:     "task_extension_rejected",
      title:    "Хугацаа сунгалт татгалзагдлаа",
      body:     (actor) => `[${actor}] "${task.title}" даалгаврын хугацаа сунгах хүсэлтийг татгалзлаа.`,
      link:     `/tasks/${req.taskId}`,
    });
  }

  revalidatePath(`/tasks/${req.taskId}`);
  return { ok: true, data: undefined };
}
