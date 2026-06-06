"use server";

import { revalidatePath } from "next/cache";
import { eq, desc, and, inArray, isNotNull, sql } from "drizzle-orm";
import { db } from "@/db";
import { meetings, tasks, taskProgress, users, orgUnits, positions, userOrgUnits, evaluations } from "@/db/schema";
import { requirePermission, requireSession, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import {
  meetingCreateSchema,
  meetingUpdateSchema,
  addMeetingTasksSchema,
} from "@/lib/validators/meetings";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────

export type MeetingRow = {
  id: string;
  organizationId: string;
  title: string;
  meetingDate: string;
  meetingNo: string | null;
  note: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  taskTotal: number;
  taskDone: number;
};

export type MeetingDetail = MeetingRow & {
  creatorName: string | null;
  taskInProgress: number;
  taskCancelled: number;
  avgProgress: number;
  avgEvalScore: number | null;
  fullScoreCount: number;
  incompleteEvalCount: number;
  noEvalCount: number;
  taskList: MeetingTaskRow[];
};

export type MeetingTaskRow = {
  id: string;
  title: string;
  status: "todo" | "in_progress" | "review" | "done" | "cancelled";
  priority: "low" | "medium" | "high" | "urgent";
  progressPercent: number;
  dueDate: string | null;
  assignedTo: string | null;
  assigneeName: string | null;
  assigneeAvatar: string | null;
  parentTaskId: string | null;
  childCount: number;
  awaitingEvaluation: boolean;
  lastProgressNote: string | null;
  evaluationScore: string | null;
  evaluationMaxScore: string | null;
};

export type MeetingDialogData = {
  positions: { id: string; name: string }[];
  orgUnits: { id: string; name: string }[];
  users: {
    id: string;
    name: string;
    positionIds: string[];
    managedUnitIds: string[];
  }[];
};

// ── Read ──────────────────────────────────────────────────────

export async function getMeetings(): Promise<MeetingRow[]> {
  const session = await requirePermission("meetings:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const rows = await db
    .select({
      id:             meetings.id,
      organizationId: meetings.organizationId,
      title:          meetings.title,
      meetingDate:    meetings.meetingDate,
      meetingNo:      meetings.meetingNo,
      note:           meetings.note,
      createdBy:      meetings.createdBy,
      createdAt:      meetings.createdAt,
      updatedAt:      meetings.updatedAt,
      taskTotal: sql<number>`count(${tasks.id}) filter (where ${tasks.assignedTo} is not null)::int`,
      taskDone:  sql<number>`count(${tasks.id}) filter (where ${tasks.status} = 'done' and ${tasks.assignedTo} is not null)::int`,
    })
    .from(meetings)
    .leftJoin(tasks, eq(tasks.meetingId, meetings.id))
    .where(orgId ? eq(meetings.organizationId, orgId) : undefined)
    .groupBy(meetings.id)
    .orderBy(desc(meetings.meetingDate), desc(meetings.createdAt));

  return rows as MeetingRow[];
}

export async function getMeetingById(id: string): Promise<MeetingDetail | null> {
  const session = await requirePermission("meetings:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const [row] = await db
    .select({
      id:             meetings.id,
      organizationId: meetings.organizationId,
      title:          meetings.title,
      meetingDate:    meetings.meetingDate,
      meetingNo:      meetings.meetingNo,
      note:           meetings.note,
      createdBy:      meetings.createdBy,
      createdAt:      meetings.createdAt,
      updatedAt:      meetings.updatedAt,
    })
    .from(meetings)
    .where(eq(meetings.id, id))
    .limit(1);

  if (!row) return null;
  if (orgId && row.organizationId !== orgId) return null;

  const [creator, taskRows] = await Promise.all([
    db
      .select({ name: users.name })
      .from(users)
      .where(eq(users.id, row.createdBy))
      .limit(1),
    db
      .select({
        id:                 tasks.id,
        title:              tasks.title,
        status:             tasks.status,
        priority:           tasks.priority,
        progressPercent:    tasks.progressPercent,
        dueDate:            tasks.dueDate,
        assignedTo:         tasks.assignedTo,
        parentTaskId:       tasks.parentTaskId,
        awaitingEvaluation: tasks.awaitingEvaluation,
      })
      .from(tasks)
      .where(eq(tasks.meetingId, id))
      .orderBy(tasks.createdAt),
  ]);

  let taskList: MeetingTaskRow[] = [];
  if (taskRows.length > 0) {
    // Delegate subtask = parent has a real assignee (manager → specialist hand-off).
    // Excluded from taskList; their progress bubbles up to the parent row.
    const assignedToByTaskId = new Map(taskRows.map((t) => [t.id, t.assignedTo]));
    const delegateSet = new Set<string>();
    for (const t of taskRows) {
      if (t.parentTaskId !== null) {
        const parentAssignedTo = assignedToByTaskId.get(t.parentTaskId);
        if (parentAssignedTo !== undefined && parentAssignedTo !== null) {
          delegateSet.add(t.id);
        }
      }
    }

    // Visible child count excludes delegates so group-parent detection stays accurate.
    const visibleChildCountMap = new Map<string, number>();
    const assigneeIdSet = new Set<string>();
    for (const t of taskRows) {
      if (t.parentTaskId && !delegateSet.has(t.id)) {
        visibleChildCountMap.set(t.parentTaskId, (visibleChildCountMap.get(t.parentTaskId) ?? 0) + 1);
      }
      if (t.assignedTo) assigneeIdSet.add(t.assignedTo);
    }

    const visibleTaskRows = taskRows.filter((t) => !delegateSet.has(t.id));

    // Visible leaf tasks + delegates → progress targets (delegates bubble up).
    const visibleLeafSet = new Set(
      visibleTaskRows
        .filter((t) => (visibleChildCountMap.get(t.id) ?? 0) === 0 && t.assignedTo !== null)
        .map((t) => t.id),
    );
    const delegateIds = [...delegateSet];
    const progressTargetIds = [...new Set([...visibleLeafSet, ...delegateIds])];
    const evalTargetIds = [...visibleLeafSet];

    const assigneeIds = [...assigneeIdSet];

    const [assignees, progressRows, evalRows] = await Promise.all([
      assigneeIds.length > 0
        ? db
            .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
            .from(users)
            .where(inArray(users.id, assigneeIds))
        : Promise.resolve([] as { id: string; name: string; avatarUrl: string | null }[]),
      progressTargetIds.length > 0
        ? db
            .select({
              taskId:     taskProgress.taskId,
              note:       taskProgress.note,
              reportedAt: taskProgress.reportedAt,
            })
            .from(taskProgress)
            .where(and(
              inArray(taskProgress.taskId, progressTargetIds),
              isNotNull(taskProgress.note),
            ))
            .orderBy(desc(taskProgress.reportedAt))
        : Promise.resolve([] as { taskId: string; note: string | null; reportedAt: Date }[]),
      evalTargetIds.length > 0
        ? db
            .select({
              targetId: evaluations.targetId,
              score:    evaluations.score,
              maxScore: evaluations.maxScore,
            })
            .from(evaluations)
            .where(
              and(
                eq(evaluations.targetType, "task"),
                inArray(evaluations.targetId, evalTargetIds),
                eq(evaluations.evaluationType, "manager"),
              )
            )
        : Promise.resolve([] as { targetId: string; score: string; maxScore: string }[]),
    ]);

    const assigneeMap = Object.fromEntries(assignees.map((u) => [u.id, u]));

    // Own progress (visible leaves) and delegate progress (for bubbling).
    const ownProgressMap = new Map<string, { note: string; at: Date }>();
    const delegateProgressByTask = new Map<string, { note: string; at: Date }>();
    for (const p of progressRows) {
      if (!p.note) continue;
      if (visibleLeafSet.has(p.taskId) && !ownProgressMap.has(p.taskId)) {
        ownProgressMap.set(p.taskId, { note: p.note, at: p.reportedAt });
      }
      if (delegateSet.has(p.taskId) && !delegateProgressByTask.has(p.taskId)) {
        delegateProgressByTask.set(p.taskId, { note: p.note, at: p.reportedAt });
      }
    }

    // Among multiple delegates per parent, keep the most recently written note.
    const bestDelegateForParent = new Map<string, { note: string; at: Date }>();
    for (const t of taskRows) {
      if (!delegateSet.has(t.id) || !t.parentTaskId) continue;
      const entry = delegateProgressByTask.get(t.id);
      if (!entry) continue;
      const existing = bestDelegateForParent.get(t.parentTaskId);
      if (!existing || entry.at > existing.at) {
        bestDelegateForParent.set(t.parentTaskId, entry);
      }
    }

    const evalMap = new Map<string, { score: string; maxScore: string }>();
    for (const e of evalRows) {
      evalMap.set(e.targetId, { score: e.score, maxScore: e.maxScore });
    }

    taskList = visibleTaskRows.map((t) => {
      const childCount = visibleChildCountMap.get(t.id) ?? 0;
      const isIndividual = childCount === 0 && t.assignedTo !== null;
      const ev = isIndividual ? evalMap.get(t.id) : undefined;
      const delegateEntry = bestDelegateForParent.get(t.id);
      const ownEntry = isIndividual ? ownProgressMap.get(t.id) : undefined;
      return {
        ...t,
        assigneeName:       t.assignedTo ? (assigneeMap[t.assignedTo]?.name ?? null) : null,
        assigneeAvatar:     t.assignedTo ? (assigneeMap[t.assignedTo]?.avatarUrl ?? null) : null,
        childCount,
        lastProgressNote:   delegateEntry?.note ?? ownEntry?.note ?? null,
        evaluationScore:    ev?.score ?? null,
        evaluationMaxScore: ev?.maxScore ?? null,
      };
    });

    // Effective progress time per visible task (used for group-parent bubble-up ordering).
    const effectiveProgressAt = new Map<string, Date>();
    for (const [id, entry] of bestDelegateForParent) effectiveProgressAt.set(id, entry.at);
    for (const [id, entry] of ownProgressMap) {
      if (!effectiveProgressAt.has(id)) effectiveProgressAt.set(id, entry.at);
    }

    // Group parents: derive lastProgressNote from the most recently noted child.
    for (let i = 0; i < taskList.length; i++) {
      const t = taskList[i];
      if (t.childCount === 0) continue;
      let bestNote: string | null = null;
      let bestAt: Date | null = null;
      for (const child of taskList) {
        if (child.parentTaskId !== t.id || !child.lastProgressNote) continue;
        const at = effectiveProgressAt.get(child.id) ?? null;
        if (!bestAt || (at && at > bestAt)) {
          bestNote = child.lastProgressNote;
          bestAt   = at;
        }
      }
      if (bestNote !== null) {
        taskList[i] = { ...t, lastProgressNote: bestNote };
      }
    }
  }

  // Stats: only leaf tasks (childCount=0) with a real assignee
  const individualTasks = taskList.filter((t) => t.childCount === 0 && t.assignedTo !== null);
  const nonCancelled   = individualTasks.filter((t) => t.status !== "cancelled");
  const taskTotal      = individualTasks.length;
  const taskDone       = individualTasks.filter((t) => t.status === "done").length;
  const taskInProgress = individualTasks.filter((t) => t.status === "in_progress").length;
  const taskCancelled  = individualTasks.filter((t) => t.status === "cancelled").length;
  const avgProgress =
    nonCancelled.length > 0
      ? Math.round(nonCancelled.reduce((s, t) => s + t.progressPercent, 0) / nonCancelled.length)
      : 0;

  // Evaluation metrics: done individual tasks only
  const doneTasks = individualTasks.filter((t) => t.status === "done");
  let fullScoreCount = 0;
  let evalScoreSum   = 0;
  let evaluatedCount = 0;
  for (const t of doneTasks) {
    if (t.evaluationScore !== null && t.evaluationMaxScore !== null) {
      const score    = parseFloat(t.evaluationScore);
      const maxScore = parseFloat(t.evaluationMaxScore);
      if (maxScore > 0) {
        evalScoreSum += (score / maxScore) * 100;
        evaluatedCount++;
        if (score >= maxScore) fullScoreCount++;
      }
    }
  }
  const avgEvalScore = evaluatedCount > 0 ? Math.round(evalScoreSum / evaluatedCount) : null;
  // noEvalCount: дууссан ч огт үнэлгээ аваагүй (score null) эсвэл awaiting_evaluation
  const noEvalCount = doneTasks.filter((t) =>
    t.awaitingEvaluation || t.evaluationScore === null
  ).length;
  // incompleteEvalCount: үнэлэгдсэн ч оноо < max
  const incompleteEvalCount = doneTasks.filter((t) =>
    !t.awaitingEvaluation &&
    t.evaluationScore !== null &&
    t.evaluationMaxScore !== null &&
    parseFloat(t.evaluationScore) < parseFloat(t.evaluationMaxScore)
  ).length;

  return {
    ...row,
    creatorName:         creator[0]?.name ?? null,
    taskTotal,
    taskDone,
    taskInProgress,
    taskCancelled,
    avgProgress,
    avgEvalScore,
    fullScoreCount,
    incompleteEvalCount,
    noEvalCount,
    taskList,
  };
}

/** Data needed by AddMeetingTasksDialog — positions, units, users with their assignments. */
export async function getMeetingDialogData(): Promise<MeetingDialogData> {
  const session = await requirePermission("meetings:create");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const [posRows, unitRows, userRows, assignmentRows] = await Promise.all([
    db
      .select({ id: positions.id, name: positions.name })
      .from(positions)
      .where(orgId ? eq(positions.organizationId, orgId) : undefined)
      .orderBy(positions.name),

    db
      .select({ id: orgUnits.id, name: orgUnits.name })
      .from(orgUnits)
      .where(
        orgId
          ? and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true))
          : eq(orgUnits.isActive, true)
      )
      .orderBy(orgUnits.name),

    db
      .select({ id: users.id, name: users.name })
      .from(users)
      .where(
        orgId
          ? and(eq(users.organizationId, orgId), eq(users.isActive, true))
          : eq(users.isActive, true)
      )
      .orderBy(users.name),

    db
      .select({
        userId:     userOrgUnits.userId,
        positionId: userOrgUnits.positionId,
        orgUnitId:  userOrgUnits.orgUnitId,
        isManager:  userOrgUnits.isManager,
      })
      .from(userOrgUnits)
      .innerJoin(users, eq(userOrgUnits.userId, users.id))
      .where(
        orgId
          ? and(eq(users.organizationId, orgId), eq(users.isActive, true))
          : eq(users.isActive, true)
      ),
  ]);

  // Build per-user position + managed-unit index
  const positionMap: Record<string, string[]> = {};
  const managedMap: Record<string, string[]> = {};
  for (const a of assignmentRows) {
    if (a.positionId) {
      positionMap[a.userId] ??= [];
      positionMap[a.userId].push(a.positionId);
    }
    if (a.isManager) {
      managedMap[a.userId] ??= [];
      managedMap[a.userId].push(a.orgUnitId);
    }
  }

  return {
    positions: posRows,
    orgUnits:  unitRows,
    users: userRows.map((u) => ({
      id:             u.id,
      name:           u.name,
      positionIds:    positionMap[u.id] ?? [],
      managedUnitIds: managedMap[u.id] ?? [],
    })),
  };
}

// ── Create ────────────────────────────────────────────────────

export async function createMeeting(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("meetings:create");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = superAdmin
      ? ((formData.get("organizationId") as string) ?? (await getSessionOrgId()))
      : await getSessionOrgId();

    const raw = {
      title:       formData.get("title") as string,
      meetingDate: formData.get("meetingDate") as string,
      meetingNo:   formData.get("meetingNo") || "",
      note:        formData.get("note") || "",
    };

    const parsed = meetingCreateSchema.safeParse({
      ...raw,
      organizationId: orgId,
      createdBy:      session.user.id,
    });
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;
    const [created] = await db
      .insert(meetings)
      .values({
        organizationId: d.organizationId,
        title:          d.title,
        meetingDate:    d.meetingDate,
        meetingNo:      d.meetingNo,
        note:           d.note,
        createdBy:      d.createdBy,
      })
      .returning({ id: meetings.id });

    await logAudit({
      organizationId: d.organizationId,
      userId:         session.user.id,
      action:         "meeting.create",
      entityType:     "meeting",
      entityId:       created.id,
      metadata:       { title: d.title },
    });

    revalidatePath("/meetings");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Update ────────────────────────────────────────────────────

export async function updateMeeting(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("meetings:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [current] = await db
      .select({ organizationId: meetings.organizationId })
      .from(meetings)
      .where(eq(meetings.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Хурал олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ хурлыг засах эрх байхгүй." };
      }
    }

    const raw = {
      title:       formData.get("title") as string,
      meetingDate: formData.get("meetingDate") as string,
      meetingNo:   formData.get("meetingNo") || "",
      note:        formData.get("note") || "",
    };

    const parsed = meetingUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;
    await db
      .update(meetings)
      .set({
        title:       d.title,
        meetingDate: d.meetingDate,
        meetingNo:   d.meetingNo,
        note:        d.note,
        updatedAt:   new Date(),
      })
      .where(eq(meetings.id, id));

    revalidatePath("/meetings");
    revalidatePath(`/meetings/${id}`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Add Tasks ─────────────────────────────────────────────────

export async function addMeetingTasks(
  payload: unknown
): Promise<ActionResult<{ created: number; skipped: number }>> {
  try {
    const session = await requirePermission("meetings:create");
    const superAdmin = await isSuperAdmin(session.user.id);

    const parsed = addMeetingTasksSchema.safeParse(payload);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;

    // Verify meeting exists and belongs to the caller's org
    const [meeting] = await db
      .select({ organizationId: meetings.organizationId })
      .from(meetings)
      .where(eq(meetings.id, d.meetingId))
      .limit(1);
    if (!meeting) return { ok: false, error: "Хурал олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (meeting.organizationId !== orgId) {
        return { ok: false, error: "Энэ хуралд үүрэг нэмэх эрх байхгүй." };
      }
    }

    // Security: validate each userId — must belong to same org and be active
    const uniqueIds = [...new Set(d.userIds)];
    const validUsers = await db
      .select({ id: users.id })
      .from(users)
      .where(
        and(
          eq(users.organizationId, meeting.organizationId),
          eq(users.isActive, true),
          inArray(users.id, uniqueIds)
        )
      );

    const validUserIds = validUsers.map((u) => u.id);
    const skipped = uniqueIds.length - validUserIds.length;

    if (validUserIds.length === 0) {
      return { ok: false, error: "Зөвшөөрөгдсөн идэвхтэй хэрэглэгч олдсонгүй." };
    }

    const commonFields = {
      organizationId: meeting.organizationId,
      meetingId:      d.meetingId,
      title:          d.title,
      description:    d.description ?? null,
      assignedBy:     session.user.id,
      priority:       d.priority,
      dueDate:        d.dueDate ?? null,
    };

    let individualTaskIds: { id: string; userId: string }[];

    if (validUserIds.length === 1) {
      // Single user — direct task (no parent/child hierarchy)
      const [created] = await db
        .insert(tasks)
        .values({ ...commonFields, assignedTo: validUserIds[0] })
        .returning({ id: tasks.id });
      individualTaskIds = [{ id: created.id, userId: validUserIds[0] }];
    } else {
      // Multiple users — one parent task (assignedTo=null) + one child per user
      const [parent] = await db
        .insert(tasks)
        .values({ ...commonFields, assignedTo: null })
        .returning({ id: tasks.id });

      const children = await db
        .insert(tasks)
        .values(
          validUserIds.map((userId) => ({
            ...commonFields,
            assignedTo:   userId,
            parentTaskId: parent.id,
          }))
        )
        .returning({ id: tasks.id });

      individualTaskIds = children.map((c, i) => ({ id: c.id, userId: validUserIds[i] }));
    }

    // Notify each individual assignee
    await Promise.all(
      individualTaskIds.map(({ id: taskId, userId }) =>
        notify({
          organizationId: meeting.organizationId,
          userId,
          actorId:        session.user.id,
          type:           "task_assigned",
          title:          "Хуралд үүрэг хуваарилагдлаа",
          body:           `«${d.title}» үүрэг танд хуваарилагдлаа.`,
          link:           `/tasks/${taskId}`,
        })
      )
    );

    await logAudit({
      organizationId: meeting.organizationId,
      userId:         session.user.id,
      action:         "meeting.tasks.add",
      entityType:     "meeting",
      entityId:       d.meetingId,
      metadata:       { title: d.title, count: individualTaskIds.length, skipped },
    });

    revalidatePath(`/meetings/${d.meetingId}`);
    revalidatePath("/tasks");
    return { ok: true, data: { created: individualTaskIds.length, skipped } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Delete ────────────────────────────────────────────────────

export async function deleteMeeting(id: string): Promise<ActionResult> {
  try {
    await requirePermission("meetings:delete");

    const [current] = await db
      .select({ organizationId: meetings.organizationId })
      .from(meetings)
      .where(eq(meetings.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Хурал олдсонгүй." };

    const [taskCheck] = await db
      .select({ id: tasks.id })
      .from(tasks)
      .where(eq(tasks.meetingId, id))
      .limit(1);
    if (taskCheck) {
      return {
        ok: false,
        error: "Даалгавартай хуралыг устгах боломжгүй. Эхлээд хуралд хамаарах даалгаврыг устгана уу.",
      };
    }

    await db.delete(meetings).where(eq(meetings.id, id));

    await logAudit({
      organizationId: current.organizationId,
      userId:         (await requireSession()).user.id,
      action:         "meeting.delete",
      entityType:     "meeting",
      entityId:       id,
      metadata:       {},
    });

    revalidatePath("/meetings");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
