"use server";

import { revalidatePath } from "next/cache";
import { randomUUID } from "crypto";
import { eq, and, or, inArray, notInArray, ne, desc, ilike, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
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
  getUnitScopeIds,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { usersInUnits } from "@/server/queries/scope";
import { activeProfileFilter } from "@/lib/leave-guard";
import { privateStorage, validateUpload, UPLOAD_PRESETS, parseOwnedUploadUrl } from "@/lib/storage";
import { registerUpload } from "@/lib/storage/registry";
import {
  createTasksSchema,
  submitTaskSchema,
  returnTaskSchema,
  closeTaskSchema,
  cancelTaskSchema,
  reopenTaskSchema,
  requestExtensionSchema,
  reviewExtensionSchema,
  reassignTaskSchema,
} from "@/lib/validators/tasks";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import type { TaskPriority, TaskStatus, ExtensionRequestStatus } from "@/db/schema/tasks";
import { writeAuditLog } from "@/lib/audit";
import { ubEndOfDay } from "@/lib/utils/tz";
import { expectTransitioned, staleAsResult } from "@/lib/state-guard";
import { getActingFor, notifyWithDelegates } from "@/lib/delegation";
import {
  checkReopenTask,
  autoStartStatus,
  checkSubmitTask,
  checkReturnTask,
  checkCloseTask,
  checkCancelTask,
  checkReassignTask,
  canActAsGiver,
  checkRequestExtension,
  checkExtensionPending,
  checkExtensionReviewer,
  checkApprovedExtensionDate,
  hasOrgWideAssignPermission,
  isTaskParty,
  hasTaskOverviewPermission,
  findOutOfScopeAssignees,
} from "@/lib/tasks/rules";
import {
  TASK_PAGE_SIZE,
  ACTIVE_TASK_STATUSES,
  CLOSED_TASK_STATUSES,
  MY_TASK_VIEWS,
  ASSIGNED_TASK_VIEWS,
  UNIT_TASK_VIEWS,
  parseTaskListParams,
  likeContains,
  clampPage,
  type TaskListFilter,
  type TaskStatsPeriod,
  type MyTaskView,
  type AssignedTaskView,
  type UnitTaskView,
} from "@/lib/tasks/list-params";
import { UB_TZ } from "@/lib/utils/tz";
import { requireModule } from "@/lib/modules/state";

// ── Helpers ──────────────────────────────────────────────────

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
  // Q-21: org-wide assignment is its own permission (tasks:assign:org)
  if (hasOrgWideAssignPermission(perms)) return { type: "wide" };

  // Q-31: every membership (primary or secondary) + descendants, same as other modules
  const unitIds = await getUnitScopeIds(userId, orgId);
  if (unitIds.length === 0) return { type: "none" };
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
  // Q-31: anyone with a membership in the scope (the list still shows their primary unit)
  const scopeUserIds = scope.type === "unit" ? await usersInUnits(orgId, scope.unitIds) : [];
  if (scope.type === "unit" && scopeUserIds.length === 0) return { scope: "unit", users: [] };
  const baseCondition =
    scope.type === "wide"
      ? and(eq(users.organizationId, orgId), eq(users.isActive, true), ne(users.id, session.user.id), activeProfile)
      : and(
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
          ne(users.id, session.user.id),
          inArray(users.id, scopeUserIds),
          activeProfile,
        );

  const rawRows = await withOrg(orgId, (tx) => tx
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
    .orderBy(users.id));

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

// ── Lists (RM-17 / D-40: server-paged, 50 per page) ──────────
// The list state comes from the URL (src/lib/tasks/list-params.ts); every list action takes
// the raw searchParams and parses them itself (client-callable → never trust the shape).

type RawListParams = Record<string, string | string[] | undefined>;
const asRaw = (p: unknown): RawListParams => (p && typeof p === "object" ? (p as RawListParams) : {});

const ACTIVE = [...ACTIVE_TASK_STATUSES];
const CLOSED = [...CLOSED_TASK_STATUSES];
const overdueActive = () => and(inArray(tasks.status, ACTIVE), sql`${tasks.dueDate} < now()`)!;
const countWhere = (cond: SQL) => sql<number>`count(*) filter (where ${cond})`.mapWith(Number);
const countAll = () => sql<number>`count(*)`.mapWith(Number);
const pageOffset = (page: number) => (page - 1) * TASK_PAGE_SIZE;

function titlePriorityConds(f: TaskListFilter): SQL[] {
  const c: SQL[] = [];
  if (f.q) c.push(ilike(tasks.title, likeContains(f.q)));
  if (f.priority) c.push(eq(tasks.priority, f.priority));
  return c;
}

export type TaskListPage<T, C, V extends string> = {
  rows: T[];
  /** Rows matching the view + filters (all pages). */
  total: number;
  page: number;
  totalPages: number;
  /** Per-view counts without the search/priority/overdue filters (tab badges). */
  counts: C;
  filter: TaskListFilter & { view: V; period: TaskStatsPeriod };
};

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

export type MyTaskCounts = Record<MyTaskView, number> & { overdue: number };

function myViewCond(view: MyTaskView): SQL {
  if (view === "active") return inArray(tasks.status, ACTIVE);
  return eq(tasks.status, view);
}

export async function getMyTasks(params?: unknown): Promise<TaskListPage<MyTask, MyTaskCounts, MyTaskView>> {
  await requireModule("tasks");
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const filter = parseTaskListParams(asRaw(params), MY_TASK_VIEWS);

  const base = and(eq(tasks.assignedTo, session.user.id), eq(tasks.organizationId, orgId))!;
  const where = and(base, myViewCond(filter.view), ...titlePriorityConds(filter), ...(filter.overdue ? [overdueActive()] : []))!;

  const [[counts], [{ total }]] = await Promise.all([
    db.select({
      active:    countWhere(inArray(tasks.status, ACTIVE)),
      submitted: countWhere(eq(tasks.status, "submitted")),
      closed:    countWhere(eq(tasks.status, "closed")),
      cancelled: countWhere(eq(tasks.status, "cancelled")),
      overdue:   countWhere(overdueActive()),
    }).from(tasks).where(base),
    db.select({ total: countAll() }).from(tasks).where(where),
  ]);
  const { page, totalPages } = clampPage(filter.page, total);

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
    .where(where)
    // Active: overdue first, then nearest deadline, no deadline last (= the old client sort)
    .orderBy(...(filter.view === "active" ? [sql`${tasks.dueDate} asc nulls last`] : []), desc(tasks.createdAt), desc(tasks.id))
    .limit(TASK_PAGE_SIZE)
    .offset(pageOffset(page));

  return { rows: rows as MyTask[], total, page, totalPages, counts, filter: { ...filter, page } };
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

/** Batches per view; `review` counts the submitted tasks waiting for the assigner. */
export type AssignedCounts = Record<AssignedTaskView, number>;

// A batch is "review" if any task is submitted, else "closed" if every task is closed/cancelled,
// else "active". Title/priority are identical within a batch (one createTasks call); the due date
// can differ after an extension, so the batch shows the earliest one.
const hasSubmitted = () => sql`bool_or(${tasks.status} = 'submitted')`;
const allClosed = () => sql`bool_and(${inArray(tasks.status, CLOSED)})`;

function assignedViewHaving(view: AssignedTaskView): SQL {
  if (view === "review") return hasSubmitted();
  if (view === "closed") return sql`(not ${hasSubmitted()} and ${allClosed()})`;
  return sql`(not ${hasSubmitted()} and not ${allClosed()})`;
}

export async function getAssignedByMe(params?: unknown): Promise<TaskListPage<AssignedBatch, AssignedCounts, AssignedTaskView>> {
  await requireModule("tasks");
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const filter = parseTaskListParams(asRaw(params), ASSIGNED_TASK_VIEWS);

  const base = and(eq(tasks.assignedBy, session.user.id), eq(tasks.organizationId, orgId))!;
  const where = and(base, ...titlePriorityConds(filter))!;
  const having = and(
    assignedViewHaving(filter.view),
    ...(filter.overdue ? [sql`bool_or(${overdueActive()})`] : []),
  )!;

  const perBatch = db
    .select({
      sub:    sql<boolean>`${hasSubmitted()}`.as("has_sub"),
      closed: sql<boolean>`${allClosed()}`.as("all_closed"),
      subN:   sql<number>`count(*) filter (where ${tasks.status} = 'submitted')`.as("sub_n"),
    })
    .from(tasks).where(base).groupBy(tasks.batchId).as("b");
  const matching = db.select({ batchId: tasks.batchId }).from(tasks).where(where).groupBy(tasks.batchId).having(having).as("m");

  const [[counts], [{ total }]] = await Promise.all([
    db.select({
      active: sql<number>`count(*) filter (where not ${perBatch.sub} and not ${perBatch.closed})`.mapWith(Number),
      review: sql<number>`coalesce(sum(${perBatch.subN}), 0)`.mapWith(Number),
      closed: sql<number>`count(*) filter (where not ${perBatch.sub} and ${perBatch.closed})`.mapWith(Number),
    }).from(perBatch),
    db.select({ total: countAll() }).from(matching),
  ]);
  const { page, totalPages } = clampPage(filter.page, total);

  // Deadline shown/sorted for a batch: the earliest open task's, else the earliest overall
  const minDue = sql`coalesce(min(${tasks.dueDate}) filter (where ${inArray(tasks.status, ACTIVE)}), min(${tasks.dueDate}))`;
  const maxCreated = sql`max(${tasks.createdAt})`;
  const batchRows = await db
    .select({
      batchId:   tasks.batchId,
      title:     sql<string>`min(${tasks.title})`,
      priority:  sql<string>`min(${tasks.priority})`,
      dueDate:   minDue.mapWith(tasks.dueDate),
      createdAt: maxCreated.mapWith(tasks.createdAt),
    })
    .from(tasks)
    .where(where)
    .groupBy(tasks.batchId)
    .having(having)
    .orderBy(...(filter.view === "active" ? [sql`${minDue} asc nulls last`] : []), sql`${maxCreated} desc`, desc(tasks.batchId))
    .limit(TASK_PAGE_SIZE)
    .offset(pageOffset(page));

  const batchIds = batchRows.map((b) => b.batchId);
  const assignee = alias(users, "assignee");
  const taskRows = batchIds.length === 0 ? [] : await db
    .select({
      taskId:            tasks.id,
      batchId:           tasks.batchId,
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
    .where(and(base, inArray(tasks.batchId, batchIds)))
    .orderBy(desc(tasks.createdAt), desc(tasks.id));

  const byBatch = new Map<string, BatchTask[]>(batchIds.map((id) => [id, []]));
  for (const r of taskRows) {
    byBatch.get(r.batchId)?.push({
      taskId:            r.taskId,
      assigneeId:        r.assigneeId,
      assigneeLastName:  r.assigneeLastName,
      assigneeFirstName: r.assigneeFirstName,
      unitName:          r.unitName ?? null,
      status:            r.status as TaskStatus,
      starRating:        r.starRating ?? null,
      closedAt:          r.closedAt ?? null,
    });
  }
  const rows: AssignedBatch[] = batchRows.map((b) => ({
    batchId:   b.batchId,
    title:     b.title,
    priority:  b.priority as TaskPriority,
    dueDate:   b.dueDate ?? null,
    createdAt: b.createdAt,
    tasks:     byBatch.get(b.batchId) ?? [],
  }));

  return { rows, total, page, totalPages, counts, filter: { ...filter, page } };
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

export type UnitTaskCounts = Record<Exclude<UnitTaskView, "stats">, number> & { overdue: number };

export type UnitTaskStat = {
  assigneeId: string;
  name: string;
  unitName: string | null;
  closedCount: number;
  avgStar: number | null;
  activeCount: number;
  overdueCount: number;
};

export type GetUnitTasksResult = TaskListPage<UnitTask, UnitTaskCounts, UnitTaskView> & {
  isWide: boolean;
  /** Wide view: tasks per org unit ("" = no unit) for the group headers, across all pages. */
  unitTotals: Record<string, number>;
  /** Only for view=stats: per-assignee aggregates (SQL GROUP BY, not the rows). */
  stats: UnitTaskStat[] | null;
};

function unitViewCond(view: UnitTaskView): SQL {
  if (view === "review") return eq(tasks.status, "submitted");
  if (view === "closed") return inArray(tasks.status, CLOSED);
  return inArray(tasks.status, ACTIVE);
}

function statsClosedSince(period: TaskStatsPeriod): SQL | null {
  if (period === "last30") return sql`now() - interval '30 days'`;
  // Calendar month in UB time, independent of the server/session zone (Q-50)
  if (period === "thisMonth") return sql`(date_trunc('month', now() at time zone ${UB_TZ}) at time zone ${UB_TZ})`;
  return null;
}

export async function getUnitTasks(params?: unknown): Promise<GetUnitTasksResult> {
  const session = await requirePermission("tasks:assign");
  const orgId = await getSessionOrgId();
  const filter = parseTaskListParams(asRaw(params), UNIT_TASK_VIEWS);

  const scope = await resolveAssignerScope(session.user.id, orgId);
  if (scope.type === "none") {
    return {
      rows: [], total: 0, page: 1, totalPages: 1, filter: { ...filter, page: 1 },
      counts: { active: 0, review: 0, closed: 0, overdue: 0 },
      isWide: false, unitTotals: {}, stats: filter.view === "stats" ? [] : null,
    };
  }
  const isWide = scope.type === "wide";

  // Same rule as getTaskById (TASK-005): the task's unit is in scope, or its assignee is (Q-31)
  const scopeUserIds = scope.type === "unit" ? await usersInUnits(orgId, scope.unitIds) : [];
  const base =
    scope.type === "wide"
      ? eq(tasks.organizationId, orgId)
      : and(
          eq(tasks.organizationId, orgId),
          scopeUserIds.length > 0
            ? or(inArray(tasks.orgUnitId, scope.unitIds), inArray(tasks.assignedTo, scopeUserIds))
            : inArray(tasks.orgUnitId, scope.unitIds),
        )!;

  const countsQuery = db.select({
    active:  countWhere(inArray(tasks.status, ACTIVE)),
    review:  countWhere(eq(tasks.status, "submitted")),
    closed:  countWhere(inArray(tasks.status, CLOSED)),
    overdue: countWhere(overdueActive()),
  }).from(tasks).where(base);

  const assignee = alias(users, "assignee");

  if (filter.view === "stats") {
    const [counts] = await countsQuery;
    const since = statsClosedSince(filter.period);
    const closedInRange = since
      ? and(eq(tasks.status, "closed"), sql`${tasks.closedAt} >= ${since}`)!
      : eq(tasks.status, "closed");
    const avgStar = sql<number | null>`(avg(${tasks.starRating}) filter (where ${closedInRange}))::float8`;
    const stats = await db
      .select({
        assigneeId:   tasks.assignedTo,
        lastName:     assignee.lastName,
        firstName:    assignee.firstName,
        unitName:     sql<string | null>`(array_agg(${orgUnits.name} order by ${tasks.createdAt} desc) filter (where ${orgUnits.name} is not null))[1]`,
        closedCount:  countWhere(closedInRange),
        avgStar,
        activeCount:  countWhere(inArray(tasks.status, ACTIVE)),
        overdueCount: countWhere(overdueActive()),
      })
      .from(tasks)
      .innerJoin(assignee, eq(assignee.id, tasks.assignedTo))
      .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
      .where(base)
      .groupBy(tasks.assignedTo, assignee.lastName, assignee.firstName)
      .orderBy(sql`${avgStar} desc nulls last`, assignee.lastName, assignee.firstName);
    return {
      rows: [], total: 0, page: 1, totalPages: 1, filter: { ...filter, page: 1 }, counts, isWide, unitTotals: {},
      stats: stats.map((s) => ({
        assigneeId:   s.assigneeId,
        name:         `${s.lastName} ${s.firstName}`,
        unitName:     s.unitName ?? null,
        closedCount:  s.closedCount,
        avgStar:      s.avgStar === null ? null : Number(s.avgStar),
        activeCount:  s.activeCount,
        overdueCount: s.overdueCount,
      })),
    };
  }

  const where = and(base, unitViewCond(filter.view), ...titlePriorityConds(filter), ...(filter.overdue ? [overdueActive()] : []))!;
  const [[counts], [{ total }], unitCounts] = await Promise.all([
    countsQuery,
    db.select({ total: countAll() }).from(tasks).where(where),
    isWide
      ? db.select({ unitId: tasks.orgUnitId, n: countAll() }).from(tasks).where(where).groupBy(tasks.orgUnitId)
      : Promise.resolve([] as { unitId: string | null; n: number }[]),
  ]);
  const { page, totalPages } = clampPage(filter.page, total);

  const assigner = alias(users, "assigner");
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
    .where(where)
    // Wide: grouped by unit, so a unit's tasks stay together across pages
    .orderBy(
      ...(isWide ? [sql`${orgUnits.name} asc nulls last`, sql`${tasks.orgUnitId} asc nulls last`] : []),
      ...(filter.view === "active" ? [sql`${tasks.dueDate} asc nulls last`] : []),
      desc(tasks.createdAt),
      desc(tasks.id),
    )
    .limit(TASK_PAGE_SIZE)
    .offset(pageOffset(page));

  const unitTotals: Record<string, number> = {};
  for (const u of unitCounts) unitTotals[u.unitId ?? ""] = u.n;

  return { rows: rows as UnitTask[], total, page, totalPages, counts, filter: { ...filter, page }, isWide, unitTotals, stats: null };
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
  /** RM-04: what the viewer may do as the giver — themselves, as the giver's active substitute, or not. */
  viewerGiverRole: "self" | "substitute" | null;
  /** RM-04 / Q-36: the viewer may change the assignee. */
  viewerCanReassign: boolean;
  actions: {
    id: string;
    actorLastName: string;
    actorFirstName: string;
    /** RM-04: the substitute acted for this person ("… (…-г орлон)"). */
    onBehalfOfName: string | null;
    actionType: string;
    note: string | null;
    attachmentUrl: string | null;
    createdAt: Date;
  }[];
};

export async function getTaskById(
  taskId: string
): Promise<TaskDetail | null> {
  await requireModule("tasks");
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
      orgUnitId:        tasks.orgUnitId,
      unitName:         orgUnits.name,
    })
    .from(tasks)
    .leftJoin(orgUnits, eq(tasks.orgUnitId, orgUnits.id))
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!row) return null;

  // Access check: a party, or an assigner whose scope covers this task (TASK-005 / Q-31)
  const uid = session.user.id;
  const actingFor = await getActingFor(uid);
  // RM-04: the giver's active substitute sees the task too
  const isParty = isTaskParty(uid, row) || (actingFor.includes(row.assignedBy) && row.assignedTo !== uid);
  if (!isParty) {
    if (!hasTaskOverviewPermission(await getMyPermissions())) return null;
    const scope = await resolveAssignerScope(uid, orgId);
    if (scope.type === "none") return null;
    if (scope.type === "unit") {
      const inUnit = row.orgUnitId !== null && scope.unitIds.includes(row.orgUnitId);
      if (!inUnit && !(await usersInUnits(orgId, scope.unitIds)).includes(row.assignedTo)) return null;
    }
  }

  // Fetch assigner + assignee names
  const [assignerRow, assigneeRow] = await Promise.all([
    db.select({ lastName: users.lastName, firstName: users.firstName }).from(users).where(eq(users.id, row.assignedBy)).limit(1),
    db.select({ lastName: users.lastName, firstName: users.firstName }).from(users).where(eq(users.id, row.assignedTo)).limit(1),
  ]);

  // Fetch timeline
  const actor = alias(users, "actor");
  const behalf = alias(users, "behalf");
  const actionRows = await db
    .select({
      id:             taskActions.id,
      actorLastName:  actor.lastName,
      actorFirstName: actor.firstName,
      onBehalfOfName: sql<string | null>`case when ${behalf.id} is null then null else trim(concat(${behalf.lastName}, ' ', ${behalf.firstName})) end`,
      actionType:     taskActions.actionType,
      note:           taskActions.note,
      attachmentUrl:  taskActions.attachmentUrl,
      createdAt:      taskActions.createdAt,
    })
    .from(taskActions)
    .innerJoin(actor, eq(actor.id, taskActions.actorId))
    .leftJoin(behalf, eq(behalf.id, taskActions.onBehalfOf))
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
    viewerGiverRole:   row.assignedBy === uid ? "self" : canActAsGiver(uid, row, actingFor) ? "substitute" : null,
    viewerCanReassign: checkReassignTask(uid, { ...row, status: row.status }, "00000000-0000-0000-0000-000000000000", {
      actingFor,
      orgWide: (await isSuperAdmin(uid)) || hasOrgWideAssignPermission(await getMyPermissions()),
    }) === null,
    actions:          actionRows,
  };
}

// ── File upload ──────────────────────────────────────────────

/** Q-33: даалгаврын хавсралтыг нэгдсэн validateUpload-аар шалгаад `tasks/{orgId}`-д хадгална. */
async function storeTaskFile(formData: FormData, orgId: string, uploaderId: string): Promise<ActionResult<{ url: string }>> {
  const file = formData.get("file") as File | null;
  const check = await validateUpload(file, { types: UPLOAD_PRESETS.task });
  if (!check.ok) return { ok: false, error: check.error };
  const { url } = await privateStorage.uploadFile(file!, `tasks/${orgId}`, { ext: check.file.ext });
  await registerUpload({ url, uploaderId: uploaderId, fileName: check.file.safeName, mimeType: check.file.mime, sizeBytes: check.file.size });
  return { ok: true, data: { url } };
}

export async function uploadTaskFile(
  formData: FormData
): Promise<ActionResult<{ url: string }>> {
  try {
    const session = await requirePermission("tasks:assign");
    const orgId = await getSessionOrgId();
    return await storeTaskFile(formData, orgId, session.user.id);
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа" };
  }
}

/**
 * Даалгаврын хавсралтын URL: хоосон → null; бусад тохиолдолд ЗӨВХӨН энэ байгууллагын `tasks/{orgId}`
 * хавтаст серверээс хуулсан файл байх ёстой (гадаад/фишинг линк хадгалахгүй). Буруу бол `false`.
 */
function ownedTaskAttachment(url: string | undefined, orgId: string): string | null | false {
  if (!url) return null;
  const owned = parseOwnedUploadUrl(url, { module: "tasks", orgId, allowedTypes: UPLOAD_PRESETS.task });
  return owned ? url : false;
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
  const cleanUrl = ownedTaskAttachment(attachmentUrl, orgId);
  if (cleanUrl === false) {
    const error = "Хавсралтын холбоос буруу байна.";
    return { ok: false, error, fieldErrors: { attachmentUrl: error } };
  }

  if (assigneeIds.includes(session.user.id)) {
    return { ok: false, error: "Өөртөө даалгавар өгөх боломжгүй." };
  }

  // Verify all assignees belong to org, are active, and not on leave
  const validAssignees = await withOrg(orgId, (tx) => tx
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
    ));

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
    const outOfScope = findOutOfScopeAssignees(validAssignees, await usersInUnits(orgId, scope.unitIds));
    if (outOfScope.length > 0) {
      return { ok: false, error: "Зарим хүн таны нэгжийн хамрах хүрээнд ороогүй байна." };
    }
  }

  const batchId = randomUUID();
  const parsedDue = dueDate ? ubEndOfDay(dueDate) : null;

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
  revalidatePath("/tasks");
  return { ok: true, data: { batchId, count: validAssignees.length } };
}

// ── Submission file upload (for assignees) ───────────────────

export async function uploadSubmissionFile(
  formData: FormData
): Promise<ActionResult<{ url: string }>> {
  try {
    await requireModule("tasks");
    const session = await requireSession();
    const orgId = await getSessionOrgId();
    return await storeTaskFile(formData, orgId, session.user.id);
  } catch {
    return { ok: false, error: "Файл хуулахад алдаа гарлаа" };
  }
}

// ── Task lifecycle mutations ─────────────────────────────────

/**
 * Q-44: өгөгч хаасан даалгаврыг шалтгаантай дахин нээнэ (closed → in_progress).
 * Одны үнэлгээ, хаасан огноо цэвэрлэгдэнэ; өмнөх үнэлгээ audit-д хадгалагдана.
 */
export async function reopenTask(input: unknown): Promise<ActionResult<void>> {
  await requireModule("tasks");
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const parsed = reopenTaskSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: parsed.error.issues[0]?.message ?? "Оролт буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { taskId, reason } = parsed.data;

  const [task] = await db
    .select({
      assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status,
      title: tasks.title, starRating: tasks.starRating, closedAt: tasks.closedAt,
    })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  const reopenError = checkReopenTask(session.user.id, task);
  if (reopenError) return { ok: false, error: reopenError };

  const txResult = await staleAsResult(() => db.transaction(async (tx) => {
    expectTransitioned(await tx
      .update(tasks)
      .set({ status: "in_progress", starRating: null, closedAt: null, updatedAt: new Date() })
      .where(and(eq(tasks.id, taskId), eq(tasks.status, "closed")))
      .returning({ id: tasks.id }));
    await tx.insert(taskActions).values({ taskId, actorId: session.user.id, actionType: "reopened", note: reason });
  }));
  if (!txResult.ok) return txResult;

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.reopened",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгавар дахин нээгдлээ`,
    metadata: { reason, previousStarRating: task.starRating, previousClosedAt: task.closedAt },
  });
  void notify({
    organizationId: orgId,
    userId:   task.assignedTo,
    actorId:  session.user.id,
    type:     "task_reopened",
    title:    "Даалгавар дахин нээгдлээ",
    body:     (actor) => `[${actor}] "${task.title}" даалгаврыг дахин нээлээ: ${reason}`,
    link:     `/tasks/${taskId}`,
  });

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return { ok: true, data: undefined };
}

export async function submitTask(input: unknown): Promise<ActionResult<void>> {
  await requireModule("tasks");
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  const parsed = submitTaskSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Оролт буруу байна." };

  const { taskId, note, attachmentUrl } = parsed.data;
  const cleanUrl = ownedTaskAttachment(attachmentUrl, orgId);
  if (cleanUrl === false) return { ok: false, error: "Хавсралтын холбоос буруу байна." };

  const [task] = await db
    .select({ assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  const submitError = checkSubmitTask(session.user.id, task);
  if (submitError) return { ok: false, error: submitError };

  const txResult = await staleAsResult(() => db.transaction(async (tx) => {
    expectTransitioned(await tx.update(tasks).set({ status: "submitted", updatedAt: new Date() }).where(and(eq(tasks.id, taskId), eq(tasks.status, task.status))).returning({ id: tasks.id }));
    await tx.insert(taskActions).values({
      taskId,
      actorId:       session.user.id,
      actionType:    "submitted",
      note,
      attachmentUrl: cleanUrl,
    });
  }));
  if (!txResult.ok) return txResult;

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
  void notifyWithDelegates({ // RM-04: the giver's substitute decides too
    organizationId: orgId,
    userId:   task.assignedBy,
    actorId:  session.user.id,
    type:     "task_submitted",
    title:    "Биелэлт илгээгдлээ",
    body:     (actor) => `[${actor}] "${task.title}" даалгаварт биелэлт илгээлээ.`,
    link:     `/tasks/${taskId}`,
  });

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return { ok: true, data: undefined };
}

export async function returnTask(input: unknown): Promise<ActionResult<void>> {
  await requireModule("tasks");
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
  const actingFor = await getActingFor(session.user.id);
  const returnError = checkReturnTask(session.user.id, task, actingFor);
  if (returnError) return { ok: false, error: returnError };
  // RM-04: a substitute acts for the giver
  const onBehalfOf = task.assignedBy !== session.user.id ? task.assignedBy : null;

  const txResult = await staleAsResult(() => db.transaction(async (tx) => {
    expectTransitioned(await tx.update(tasks).set({ status: "returned", updatedAt: new Date() }).where(and(eq(tasks.id, taskId), eq(tasks.status, task.status))).returning({ id: tasks.id }));
    await tx.insert(taskActions).values({ taskId, actorId: session.user.id, actionType: "returned", note, onBehalfOf });
  }));
  if (!txResult.ok) return txResult;

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.returned",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгавар буцаагдлаа`,
    metadata: onBehalfOf ? { onBehalfOf } : undefined,
  });
  if (onBehalfOf) notifyGiverOfSubstitute(orgId, onBehalfOf, session.user.id, taskId, task.title, "буцаалаа");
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
  revalidatePath("/tasks");
  return { ok: true, data: undefined };
}

/** RM-04: tell the task giver that their substitute decided on the task in their place. */
function notifyGiverOfSubstitute(orgId: string, giverId: string, actorId: string, taskId: string, title: string, verb: string) {
  void notify({
    organizationId: orgId,
    userId:  giverId,
    actorId,
    type:    "task_substitute_action",
    title:   "Орлогч таны оронд шийдвэрлэлээ",
    body:    (actor) => `[${actor}] таныг орлон "${title}" даалгаврыг ${verb}.`,
    link:    `/tasks/${taskId}`,
  });
}

export async function closeTask(input: unknown): Promise<ActionResult<void>> {
  await requireModule("tasks");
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
  const actingFor = await getActingFor(session.user.id);
  const closeError = checkCloseTask(session.user.id, task, actingFor);
  if (closeError) return { ok: false, error: closeError };
  const onBehalfOf = task.assignedBy !== session.user.id ? task.assignedBy : null;

  const cleanNote = note || null;
  const now = new Date();

  const txResult = await staleAsResult(() => db.transaction(async (tx) => {
    await tx
      .update(tasks)
      .set({ status: "closed", starRating, closedAt: now, updatedAt: now })
      .where(and(eq(tasks.id, taskId), eq(tasks.status, task.status)))
      .returning({ id: tasks.id })
      .then(expectTransitioned);
    await tx.insert(taskActions).values({
      taskId,
      actorId:    session.user.id,
      actionType: "closed",
      note:       cleanNote,
      onBehalfOf,
    });
  }));
  if (!txResult.ok) return txResult;

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.closed",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгавар ${starRating}★ оноогоор хаагдлаа`,
    metadata: onBehalfOf ? { starRating, onBehalfOf } : { starRating },
  });
  if (onBehalfOf) notifyGiverOfSubstitute(orgId, onBehalfOf, session.user.id, taskId, task.title, "хаалаа");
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
  revalidatePath("/tasks");
  return { ok: true, data: undefined };
}

export async function cancelTask(input: unknown): Promise<ActionResult<void>> {
  await requireModule("tasks");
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
  const cancelError = checkCancelTask(session.user.id, task);
  if (cancelError) return { ok: false, error: cancelError };

  const txResult = await staleAsResult(() => db.transaction(async (tx) => {
    expectTransitioned(await tx.update(tasks).set({ status: "cancelled", updatedAt: new Date() }).where(and(eq(tasks.id, taskId), eq(tasks.status, task.status))).returning({ id: tasks.id }));
    await tx.insert(taskActions).values({ taskId, actorId: session.user.id, actionType: "cancelled" });
  }));
  if (!txResult.ok) return txResult;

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
  revalidatePath("/tasks");
  return { ok: true, data: undefined };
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
  await requireModule("tasks");
  const session = await requireSession();
  const orgId = await getSessionOrgId();

  // TASK-002: same org + same visibility rule as getTaskById (party, or task overview permission)
  const [task] = await db
    .select({ assignedBy: tasks.assignedBy, assignedTo: tasks.assignedTo })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);
  if (!task) return null;
  // RM-04: the giver's active substitute decides extensions, so they must see the request
  const canSee = isTaskParty(session.user.id, task)
    || canActAsGiver(session.user.id, task, await getActingFor(session.user.id));
  if (!canSee && !hasTaskOverviewPermission(await getMyPermissions())) return null;

  const [row] = await db
    .select()
    .from(taskExtensionRequests)
    .where(and(eq(taskExtensionRequests.taskId, taskId), eq(taskExtensionRequests.organizationId, orgId)))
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
  await requireModule("tasks");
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
  const extensionError = checkRequestExtension(session.user.id, task);
  if (extensionError) return { ok: false, error: extensionError };

  // TASK-006: the task row lock serializes concurrent requests, so "one pending" holds.
  const inserted = await db.transaction(async (tx) => {
    const [locked] = await tx.select({ status: tasks.status }).from(tasks).where(eq(tasks.id, taskId)).for("update");
    // Q-44: re-check under the row lock (a concurrent submit/cancel wins)
    if (!locked) return "Даалгавар олдсонгүй.";
    const lockedError = checkRequestExtension(session.user.id, { ...task, status: locked.status });
    if (lockedError) return lockedError;
    const [pending] = await tx
      .select({ id: taskExtensionRequests.id })
      .from(taskExtensionRequests)
      .where(and(eq(taskExtensionRequests.taskId, taskId), eq(taskExtensionRequests.status, "pending")))
      .limit(1);
    if (pending) return "Аль хэдийн хүлээгдэж буй сунгалтын хүсэлт байна.";
    await tx.insert(taskExtensionRequests).values({
      organizationId: orgId,
      taskId,
      requestedBy:    session.user.id,
      newDueDate:     ubEndOfDay(newDueDate),
      reason,
      status:         "pending",
    });
    // Q-44: the assignee's first non-submit action moves a new task to in_progress (no separate "start").
    const autoStatus = autoStartStatus(locked.status);
    if (autoStatus) {
      await tx.update(tasks).set({ status: autoStatus, updatedAt: new Date() })
        .where(and(eq(tasks.id, taskId), eq(tasks.status, locked.status)));
      await tx.insert(taskActions).values({ taskId, actorId: session.user.id, actionType: "started" });
    }
    return null;
  });
  if (inserted) return { ok: false, error: inserted };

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
  void notifyWithDelegates({ // RM-04
    organizationId: orgId,
    userId:   task.assignedBy,
    actorId:  session.user.id,
    type:     "task_extension_requested",
    title:    "Хугацаа сунгалтын хүсэлт",
    body:     (actor) => `[${actor}] "${task.title}" даалгаварт хугацаа сунгах хүсэлт илгээлээ.`,
    link:     `/tasks/${taskId}`,
  });

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return { ok: true, data: undefined };
}

export async function reviewExtensionRequest(input: unknown): Promise<ActionResult<void>> {
  await requireModule("tasks");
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
  const pendingError = checkExtensionPending(req.status);
  if (pendingError) return { ok: false, error: pendingError };

  const [task] = await db
    .select({ assignedBy: tasks.assignedBy, assignedTo: tasks.assignedTo, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, req.taskId), eq(tasks.organizationId, orgId)))
    .limit(1);

  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  const reviewerError = checkExtensionReviewer(session.user.id, task, await getActingFor(session.user.id));
  if (reviewerError) return { ok: false, error: reviewerError };
  const onBehalfOf = task.assignedBy !== session.user.id ? task.assignedBy : null;

  const now = new Date();

  if (action === "approved") {
    const dateError = checkApprovedExtensionDate(req.newDueDate, now);
    if (dateError) {
      return { ok: false, error: dateError };
    }
    // TASK-006: decide only a still-pending request, and only extend a task that is still open.
    const txResult = await staleAsResult(() => db.transaction(async (tx) => {
      expectTransitioned(await tx.update(taskExtensionRequests)
        .set({ status: "approved", reviewedBy: session.user.id, reviewedAt: now, updatedAt: now })
        .where(and(eq(taskExtensionRequests.id, requestId), eq(taskExtensionRequests.status, "pending")))
        .returning({ id: taskExtensionRequests.id }));
      expectTransitioned(await tx.update(tasks)
        .set({ dueDate: req.newDueDate, dueWarningSent: false, updatedAt: now })
        .where(and(eq(tasks.id, req.taskId), notInArray(tasks.status, ["closed", "cancelled"])))
        .returning({ id: tasks.id }), "Даалгавар хаагдсан эсвэл цуцлагдсан тул хугацааг сунгах боломжгүй.");
    }));
    if (!txResult.ok) return txResult;
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "task.extension_approved",
      targetType: "task",
      targetId: req.taskId,
      targetLabel: task.title,
      summary: `"${task.title}" даалгаварын хугацаа сунгалт зөвшөөрөгдлөө`,
      metadata: onBehalfOf ? { onBehalfOf } : undefined,
    });
    void notify({
      organizationId: orgId,
      userId:   req.requestedBy,
      actorId:  session.user.id,
      type:     "task_extension_approved",
      title:    "Хугацаа сунгалт зөвшөөрөгдлөө",
      body:     (actor) => `[${actor}] "${task.title}" даалгаврын хугацаа сунгах хүсэлтийг зөвшөөрлөө.`,
      link:     `/tasks/${req.taskId}`,
    });
  } else {
    const txResult = await staleAsResult(async () => expectTransitioned(await db.update(taskExtensionRequests)
      .set({ status: "rejected", reviewedBy: session.user.id, reviewedAt: now, reviewNote: reviewNote || null, updatedAt: now })
      .where(and(eq(taskExtensionRequests.id, requestId), eq(taskExtensionRequests.status, "pending")))
      .returning({ id: taskExtensionRequests.id })));
    if (!txResult.ok) return txResult;
    void writeAuditLog({
      organizationId: orgId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "task.extension_rejected",
      targetType: "task",
      targetId: req.taskId,
      targetLabel: task.title,
      summary: `"${task.title}" даалгаварын хугацаа сунгалт татгалзагдлаа`,
      metadata: onBehalfOf ? { onBehalfOf } : undefined,
    });
    void notify({
      organizationId: orgId,
      userId:   req.requestedBy,
      actorId:  session.user.id,
      type:     "task_extension_rejected",
      title:    "Хугацаа сунгалт татгалзагдлаа",
      body:     (actor) => `[${actor}] "${task.title}" даалгаврын хугацаа сунгах хүсэлтийг татгалзлаа.`,
      link:     `/tasks/${req.taskId}`,
    });
  }

  if (onBehalfOf) {
    notifyGiverOfSubstitute(orgId, onBehalfOf, session.user.id, req.taskId, task.title,
      action === "approved" ? "хугацаа сунгалтыг зөвшөөрлөө" : "хугацаа сунгалтыг татгалзлаа");
  }

  revalidatePath(`/tasks/${req.taskId}`);
  return { ok: true, data: undefined };
}

// ── RM-04 / Q-36: reassign (change the assignee) ──────────────

/** Whose scope limits the new assignee: org-wide → anyone; the giver → their own scope;
 *  a substitute → the giver's unit scope (the substitute decides in the giver's place). */
async function reassignScope(sessionUserId: string, giverId: string, orgId: string, orgWide: boolean): Promise<AssignerScope> {
  if (orgWide) return { type: "wide" };
  if (giverId === sessionUserId) return resolveAssignerScope(sessionUserId, orgId);
  const unitIds = await getUnitScopeIds(giverId, orgId);
  return unitIds.length === 0 ? { type: "none" } : { type: "unit", unitIds };
}

async function loadReassignContext(taskId: string) {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const [task] = await db
    .select({ assignedTo: tasks.assignedTo, assignedBy: tasks.assignedBy, status: tasks.status, title: tasks.title })
    .from(tasks)
    .where(and(eq(tasks.id, taskId), eq(tasks.organizationId, orgId)))
    .limit(1);
  const orgWide = (await isSuperAdmin(session.user.id)) || hasOrgWideAssignPermission(await getMyPermissions());
  const actingFor = await getActingFor(session.user.id);
  return { session, orgId, task, orgWide, actingFor };
}

/** People the task may be reassigned to (active, not on leave, in scope; not the giver / current assignee). */
export async function getReassignCandidates(taskId: string): Promise<ActionResult<AssignableUser[]>> {
  await requireModule("tasks");
  if (!reassignTaskSchema.shape.taskId.safeParse(taskId).success) return { ok: false, error: "Даалгавар олдсонгүй." };
  const { session, orgId, task, orgWide, actingFor } = await loadReassignContext(taskId);
  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };
  // any other id passes the "must differ" rule — only the permission / status part matters here
  const err = checkReassignTask(session.user.id, task, "00000000-0000-0000-0000-000000000000", { actingFor, orgWide });
  if (err) return { ok: false, error: err };

  const scope = await reassignScope(session.user.id, task.assignedBy, orgId, orgWide);
  if (scope.type === "none") return { ok: true, data: [] };
  const scopeIds = scope.type === "unit" ? await usersInUnits(orgId, scope.unitIds) : null;
  if (scopeIds && scopeIds.length === 0) return { ok: true, data: [] };

  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinctOn([users.id], {
      id: users.id, lastName: users.lastName, firstName: users.firstName,
      unitId: orgUnits.id, unitName: orgUnits.name, positionName: positions.name,
    })
    .from(users)
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .where(and(
      eq(users.organizationId, orgId),
      eq(users.isActive, true),
      ne(users.id, task.assignedBy),
      ne(users.id, task.assignedTo),
      activeProfileFilter,
      ...(scopeIds ? [inArray(users.id, scopeIds)] : []),
    ))
    .orderBy(users.id));
  rows.sort((a, b) => a.lastName.localeCompare(b.lastName, "mn") || a.firstName.localeCompare(b.firstName, "mn"));
  return { ok: true, data: rows };
}

export async function reassignTask(input: unknown): Promise<ActionResult<void>> {
  await requireModule("tasks");
  const parsed = reassignTaskSchema.safeParse(input);
  if (!parsed.success) {
    return { ok: false, error: "Оролтын утга буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }
  const { taskId, assigneeId, reason } = parsed.data;
  const { session, orgId, task, orgWide, actingFor } = await loadReassignContext(taskId);
  if (!task) return { ok: false, error: "Даалгавар олдсонгүй." };

  const ruleError = checkReassignTask(session.user.id, task, assigneeId, { actingFor, orgWide });
  if (ruleError) return { ok: false, error: ruleError };
  if (assigneeId === task.assignedBy) {
    const error = "Өгөгчийг өөрийнх нь даалгаврын авагч болгох боломжгүй.";
    return { ok: false, error, fieldErrors: { assigneeId: error } };
  }

  // Same checks as creating a task: active, not on leave, in scope
  const [candidate] = await withOrg(orgId, (tx) => tx
    .select({
      id: users.id,
      name: sql<string>`trim(concat(${users.lastName}, ' ', ${users.firstName}))`,
      unitId: userOrgUnits.orgUnitId,
    })
    .from(users)
    .leftJoin(userOrgUnits, and(eq(userOrgUnits.userId, users.id), eq(userOrgUnits.isPrimary, true)))
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .where(and(eq(users.id, assigneeId), eq(users.organizationId, orgId), eq(users.isActive, true), activeProfileFilter))
    .limit(1));
  if (!candidate) {
    const error = "Сонгосон хүн идэвхгүй, чөлөөтэй эсвэл энэ байгууллагад харьяалагддаггүй.";
    return { ok: false, error, fieldErrors: { assigneeId: error } };
  }
  const scope = await reassignScope(session.user.id, task.assignedBy, orgId, orgWide);
  if (scope.type === "none" || (scope.type === "unit" && !(await usersInUnits(orgId, scope.unitIds)).includes(assigneeId))) {
    const error = "Сонгосон хүн хамрах хүрээнд ороогүй байна.";
    return { ok: false, error, fieldErrors: { assigneeId: error } };
  }

  // Acting as the giver's substitute (orgWide holders act as themselves)
  const onBehalfOf = task.assignedBy !== session.user.id && actingFor.includes(task.assignedBy) && !orgWide ? task.assignedBy : null;
  const previousAssignee = task.assignedTo;

  const txResult = await staleAsResult(() => db.transaction(async (tx) => {
    // The new assignee starts fresh: status back to "new", unit follows them (unit lists / KPI),
    // and the previous assignee's pending extension request is closed (it was theirs, not the new one's).
    expectTransitioned(await tx.update(tasks)
      .set({
        assignedTo: assigneeId, orgUnitId: candidate.unitId ?? null,
        status: "new", updatedAt: new Date(),
      })
      .where(and(eq(tasks.id, taskId), eq(tasks.assignedTo, previousAssignee), notInArray(tasks.status, ["closed", "cancelled"])))
      .returning({ id: tasks.id }));
    await tx.update(taskExtensionRequests)
      .set({ status: "rejected", reviewedBy: session.user.id, reviewedAt: new Date(), reviewNote: "Даалгавар өөр хүнд шилжсэн.", updatedAt: new Date() })
      .where(and(eq(taskExtensionRequests.taskId, taskId), eq(taskExtensionRequests.status, "pending")));
    await tx.insert(taskActions).values({
      taskId, actorId: session.user.id, actionType: "reassigned",
      note: `${candidate.name} руу шилжүүлэв. Шалтгаан: ${reason}`, onBehalfOf,
    });
  }));
  if (!txResult.ok) return txResult;

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "task.reassigned",
    targetType: "task",
    targetId: taskId,
    targetLabel: task.title,
    summary: `"${task.title}" даалгаврын авагч солигдлоо → ${candidate.name}`,
    metadata: { from: previousAssignee, to: assigneeId, reason, ...(onBehalfOf ? { onBehalfOf } : {}) },
  });
  void notify({
    organizationId: orgId,
    userId:  assigneeId,
    actorId: session.user.id,
    type:    "task_assigned",
    title:   "Танд даалгавар шилжүүлэгдлээ",
    body:    (actor) => `[${actor}] "${task.title}" даалгаврыг танд шилжүүллээ.`,
    link:    `/tasks/${taskId}`,
  });
  void notify({
    organizationId: orgId,
    userId:  previousAssignee,
    actorId: session.user.id,
    type:    "task_reassigned",
    title:   "Даалгавар өөр хүнд шилжлээ",
    body:    (actor) => `[${actor}] "${task.title}" даалгаврыг ${candidate.name}-д шилжүүллээ. Шалтгаан: ${reason}`,
    link:    "/tasks",
  });
  if (onBehalfOf) notifyGiverOfSubstitute(orgId, onBehalfOf, session.user.id, taskId, task.title, `${candidate.name}-д шилжүүллээ`);

  revalidatePath(`/tasks/${taskId}`);
  revalidatePath("/tasks");
  return { ok: true, data: undefined };
}

// ── RM-04: «Орлож буй» — open tasks given by the people the viewer substitutes today ──

export type SubstituteTaskRow = {
  id: string;
  title: string;
  status: TaskStatus;
  dueDate: Date | null;
  giverName: string;
  assigneeName: string;
  hasPendingExtension: boolean;
};

export async function getSubstituteTasks(): Promise<SubstituteTaskRow[]> {
  await requireModule("tasks");
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const actingFor = await getActingFor(session.user.id);
  if (actingFor.length === 0) return [];
  const giver = alias(users, "giver");
  const assignee = alias(users, "assignee");
  const rows = await db
    .select({
      id: tasks.id,
      title: tasks.title,
      status: tasks.status,
      dueDate: tasks.dueDate,
      giverName: sql<string>`trim(concat(${giver.lastName}, ' ', ${giver.firstName}))`,
      assigneeName: sql<string>`trim(concat(${assignee.lastName}, ' ', ${assignee.firstName}))`,
      hasPendingExtension: sql<boolean>`exists (select 1 from ${taskExtensionRequests} er where er.task_id = ${tasks.id} and er.status = 'pending')`,
    })
    .from(tasks)
    .innerJoin(giver, eq(giver.id, tasks.assignedBy))
    .innerJoin(assignee, eq(assignee.id, tasks.assignedTo))
    .where(and(
      eq(tasks.organizationId, orgId),
      inArray(tasks.assignedBy, actingFor),
      // conflict of interest: never the substitute's own work
      ne(tasks.assignedTo, session.user.id),
      notInArray(tasks.status, ["closed", "cancelled"]),
    ))
    // waiting for a decision first
    .orderBy(sql`case when ${tasks.status} = 'submitted' then 0 else 1 end`, tasks.dueDate)
    .limit(200);
  return rows.map((r) => ({ ...r, status: r.status as TaskStatus }));
}
