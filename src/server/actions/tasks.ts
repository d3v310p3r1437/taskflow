"use server";

import { revalidatePath } from "next/cache";
import { eq, desc, and, inArray } from "drizzle-orm";
import { db } from "@/db";
import { tasks, taskProgress, users, orgUnits, planItems, plans } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId, requireSession } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import {
  taskCreateSchema,
  taskUpdateSchema,
  changeTaskStatusSchema,
  addTaskProgressSchema,
} from "@/lib/validators/tasks";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────

export type TaskRow = {
  id: string;
  organizationId: string;
  orgUnitId: string | null;
  planItemId: string | null;
  title: string;
  description: string | null;
  assignedTo: string;
  assignedBy: string;
  priority: "low" | "medium" | "high" | "urgent";
  status: "todo" | "in_progress" | "review" | "done" | "cancelled";
  dueDate: string | null;
  startedAt: Date | null;
  completedAt: Date | null;
  progressPercent: number;
  createdAt: Date;
  updatedAt: Date;
  assigneeName: string | null;
  assigneeAvatar: string | null;
  assignedByName: string | null;
  planItemTitle: string | null;
  orgUnitName: string | null;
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
  todo:        "Хийгдэхгүй",
  in_progress: "Хийгдэж байна",
  review:      "Хянагдаж байна",
  done:        "Дууссан",
  cancelled:   "Цуцлагдсан",
};

// ── Helpers ───────────────────────────────────────────────────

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

// ── Read ──────────────────────────────────────────────────────

export async function getTasks() {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const rows = await db
    .select({
      id: tasks.id,
      organizationId: tasks.organizationId,
      orgUnitId: tasks.orgUnitId,
      planItemId: tasks.planItemId,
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
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      planItemTitle: planItems.title,
      orgUnitName: orgUnits.name,
    })
    .from(tasks)
    .leftJoin(planItems, eq(tasks.planItemId, planItems.id))
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .where(orgId ? eq(tasks.organizationId, orgId) : undefined)
    .orderBy(desc(tasks.createdAt));

  if (rows.length === 0) return [];

  const userIds = [...new Set([...rows.map((r) => r.assignedTo), ...rows.map((r) => r.assignedBy)])];
  const allUsers = await db
    .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(inArray(users.id, userIds));

  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u]));

  return rows.map((row) => ({
    ...row,
    assigneeName: userMap[row.assignedTo]?.name ?? null,
    assigneeAvatar: userMap[row.assignedTo]?.avatarUrl ?? null,
    assignedByName: userMap[row.assignedBy]?.name ?? null,
  })) as TaskRow[];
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
      createdAt: tasks.createdAt,
      updatedAt: tasks.updatedAt,
      planItemTitle: planItems.title,
      orgUnitName: orgUnits.name,
    })
    .from(tasks)
    .leftJoin(planItems, eq(tasks.planItemId, planItems.id))
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .where(eq(tasks.id, id))
    .limit(1);

  if (!row) return null;

  const allUsers = await db
    .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(inArray(users.id, [row.assignedTo, row.assignedBy]));

  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u]));

  return {
    ...row,
    assigneeName: userMap[row.assignedTo]?.name ?? null,
    assigneeAvatar: userMap[row.assignedTo]?.avatarUrl ?? null,
    assignedByName: userMap[row.assignedBy]?.name ?? null,
  } as TaskRow;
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

/** Returns active users in the current user's org for assignment dropdowns. */
export async function getTaskOrgUsers() {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  return db
    .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(
      orgId
        ? and(eq(users.organizationId, orgId), eq(users.isActive, true))
        : eq(users.isActive, true)
    )
    .orderBy(users.name);
}

/** Returns org units for dropdowns. */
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

/** Returns plan items from active plans for linking tasks. */
export async function getTaskPlanItems() {
  const session = await requirePermission("tasks:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const rows = await db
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

  return rows;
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
    const [created] = await db
      .insert(tasks)
      .values({
        organizationId: d.organizationId,
        orgUnitId:      d.orgUnitId ?? null,
        planItemId:     d.planItemId ?? null,
        title:          d.title,
        description:    d.description || null,
        assignedTo:     d.assignedTo,
        assignedBy:     d.assignedBy,
        priority:       d.priority,
        status:         d.status,
        dueDate:        d.dueDate ?? null,
      })
      .returning({ id: tasks.id });

    await logAudit({
      organizationId: d.organizationId,
      userId:         session.user.id,
      action:         "task.create",
      entityType:     "task",
      entityId:       created.id,
      metadata:       { title: d.title, assignedTo: d.assignedTo },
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
      title:      formData.get("title") as string,
      description: (formData.get("description") as string) || undefined,
      assignedTo:  formData.get("assignedTo") as string,
      orgUnitId:   formData.get("orgUnitId") || "",
      planItemId:  formData.get("planItemId") || "",
      priority:    formData.get("priority") as string,
      status:      formData.get("status") as string,
      dueDate:     (formData.get("dueDate") as string) || "",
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
    await db
      .update(tasks)
      .set({
        orgUnitId:   d.orgUnitId ?? null,
        planItemId:  d.planItemId ?? null,
        title:       d.title,
        description: d.description || null,
        assignedTo:  d.assignedTo,
        priority:    d.priority,
        status:      d.status,
        dueDate:     d.dueDate ?? null,
        updatedAt:   new Date(),
      })
      .where(eq(tasks.id, id));

    revalidatePath("/tasks");
    revalidatePath(`/tasks/${id}`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Change Status ─────────────────────────────────────────────

export async function changeTaskStatus(
  taskId: string,
  newStatus: "todo" | "in_progress" | "review" | "done" | "cancelled"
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
        organizationId: tasks.organizationId,
        assignedTo:     tasks.assignedTo,
        status:         tasks.status,
        startedAt:      tasks.startedAt,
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

    // Cancellation requires tasks:delete unless user is the assignee
    if (newStatus === "cancelled") {
      const isSelf = current.assignedTo === session.user.id;
      if (!isSelf) {
        await requirePermission("tasks:delete");
      }
    } else {
      // Non-cancel transitions require tasks:update
      await requirePermission("tasks:update");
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
      updates.progressPercent = 100;
    }

    await db.update(tasks).set(updates).where(eq(tasks.id, taskId));

    await logAudit({
      organizationId: current.organizationId,
      userId:         session.user.id,
      action:         "task.status",
      entityType:     "task",
      entityId:       taskId,
      metadata:       { from: current.status, to: newStatus },
    });

    revalidatePath("/tasks");
    revalidatePath(`/tasks/${taskId}`);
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

    // Self-service: assignee can always report progress on their own task.
    // Others need tasks:progress permission.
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

    // Update task progress_percent and auto-advance to in_progress if still todo
    const statusUpdate: Partial<typeof tasks.$inferInsert> = {
      progressPercent: d.progressPercent,
      updatedAt:       new Date(),
    };
    if (task.status === "todo" && d.progressPercent > 0) {
      statusUpdate.status = "in_progress";
      statusUpdate.startedAt = new Date();
    }

    await db.update(tasks).set(statusUpdate).where(eq(tasks.id, d.taskId));

    await logAudit({
      organizationId: task.organizationId,
      userId:         session.user.id,
      action:         "task.progress",
      entityType:     "task",
      entityId:       d.taskId,
      metadata:       { progressPercent: d.progressPercent },
    });

    revalidatePath(`/tasks/${d.taskId}`);
    revalidatePath("/tasks");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
