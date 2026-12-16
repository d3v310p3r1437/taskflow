"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import {
  meetings,
  meetingAssignments,
  meetingAssignmentTargets,
} from "@/db/schema/meetings";
import { users, userOrgUnits } from "@/db/schema/users";
import { orgUnits, positions } from "@/db/schema/organizations";
import { employeeProfiles } from "@/db/schema/employee-profiles";
import {
  requirePermission,
  getSessionOrgId,
  requireSession,
  getMyPermissions,
  AuthError,
} from "@/lib/rbac";
import { notify, notifyMany } from "@/lib/notify";
import { resolveWriteMode, checkSubmit, checkEvaluate, isTargetOverdue, canViewAllMeetings, checkDeletable } from "@/lib/meetings/status";
import { summarizeScores, TOP_PERFORMER_MIN_EVALUATED } from "@/lib/utils/meeting-utils";
import { activeProfileFilter } from "@/lib/leave-guard";
import { zodFieldErrors, type ActionResult } from "./types";
import { writeAuditLog } from "@/lib/audit";
import {
  createMeetingSchema,
  updateMeetingSchema,
  addAssignmentSchema,
  updateAssignmentSchema,
  addTargetsSchema,
  writeFulfillmentSchema,
  delegateFulfillmentSchema,
  evaluateTargetSchema,
} from "@/lib/validators/meetings";
import { eq, and, or, inArray, desc, sql, gte, lte, ne, isNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { ubToday } from "@/lib/utils/tz";
import { expectTransitioned, staleAsResult, unchangedSince, StaleStateError } from "@/lib/state-guard";
import { requireModule } from "@/lib/modules/state";

// ── Shared sort helper for unit/position ordering ─────────────

function sortByUnitPosition<T extends {
  unitOrderIndex: number | null;
  posSortOrder: number | null;
  lastName: string;
  firstName: string;
}>(rows: T[]): T[] {
  return rows.sort((a, b) => {
    const uA = a.unitOrderIndex ?? Infinity;
    const uB = b.unitOrderIndex ?? Infinity;
    if (uA !== uB) return uA - uB;
    const pA = a.posSortOrder ?? Infinity;
    const pB = b.posSortOrder ?? Infinity;
    if (pA !== pB) return pA - pB;
    return a.lastName.localeCompare(b.lastName, "mn") || a.firstName.localeCompare(b.firstName, "mn");
  });
}

// ── Public types for UI ────────────────────────────────────────

export type MeetingListItem = {
  id: string;
  title: string;
  meetingDate: string;
  meetingNo: string | null;
  note: string | null;
  createdAt: Date;
  assignmentCount: number;
  targetCount: number;
  /** Q-04: зөвхөн үнэлэгдсэнүүдийн дундаж; үнэлэгдсэн байхгүй бол null. */
  avgScore: number | null;
  evaluatedCount: number;
};

export type AssignmentTarget = {
  id: string;
  assignmentId: string;
  assigneeUserId: string;
  assigneeLastName: string;
  assigneeFirstName: string;
  sourceType: string;
  sourcePositionId: string | null;
  status: string;
  fulfillmentText: string | null;
  submittedAt: Date | null;
  score: number | null;
  evalNote: string | null;
  evaluatedAt: Date | null;
  delegatedToUserId: string | null;
  delegatedToLastName: string | null;
  delegatedToFirstName: string | null;
  editAllowed: boolean;
  createdAt: Date;
};

export type AssignmentDetail = {
  id: string;
  meetingId: string;
  content: string;
  dueDate: string | null;
  createdBy: string;
  createdAt: Date;
  targets: AssignmentTarget[];
};

export type MeetingDetail = {
  id: string;
  organizationId: string;
  title: string;
  meetingDate: string;
  meetingNo: string | null;
  note: string | null;
  createdBy: string;
  createdAt: Date;
  updatedAt: Date;
  assignments: AssignmentDetail[];
};

export type OrgPositionOption = { id: string; name: string };
export type OrgUserOption = { id: string; lastName: string; firstName: string };

// ── Helpers ────────────────────────────────────────────────────

function canManageMeetings(perms: string[]): boolean {
  return perms.includes("*") || perms.includes("meeting:manage");
}

// MEET-004 / Q-45: soft delete — every reader filters deleted meetings/assignments.
const liveMeeting    = isNull(meetings.deletedAt);
const liveAssignment = isNull(meetingAssignments.deletedAt);

// Q-04/Q-05: one score formula — average of evaluated targets only (same as KPI meeting_score).
const evaluatedFilter = sql`${meetingAssignmentTargets.status} = 'evaluated' AND ${meetingAssignmentTargets.score} IS NOT NULL`;

// ── createMeeting ──────────────────────────────────────────────

export async function createMeeting(
  raw: unknown,
): Promise<ActionResult<{ id: string }>> {
  const session = await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  const parsed = createMeetingSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Оруулсан мэдээлэл буруу байна.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }
  const d = parsed.data;

  const [meeting] = await db
    .insert(meetings)
    .values({
      organizationId: orgId,
      title:          d.title,
      meetingDate:    d.meetingDate,
      meetingNo:      d.meetingNo || null,
      note:           d.note || null,
      createdBy:      session.user.id,
    })
    .returning({ id: meetings.id });

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "meeting.created",
    targetType: "meeting",
    targetId: meeting.id,
    targetLabel: d.title,
    summary: `"${d.title}" хурал үүсгэгдлээ`,
  });
  revalidatePath("/meetings");
  return { ok: true, data: { id: meeting.id } };
}

// ── updateMeeting ──────────────────────────────────────────────

export async function updateMeeting(
  id: string,
  raw: unknown,
): Promise<ActionResult<void>> {
  const session = await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  const parsed = updateMeetingSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Оруулсан мэдээлэл буруу байна.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }
  const d = parsed.data;

  const [existing] = await db
    .select({ id: meetings.id })
    .from(meetings)
    .where(and(eq(meetings.id, id), eq(meetings.organizationId, orgId), liveMeeting))
    .limit(1);
  if (!existing) return { ok: false, error: "Хурал олдсонгүй." };

  await db
    .update(meetings)
    .set({
      title:       d.title,
      meetingDate: d.meetingDate,
      meetingNo:   d.meetingNo || null,
      note:        d.note || null,
      updatedAt:   new Date(),
    })
    .where(and(eq(meetings.id, id), liveMeeting));

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "meeting.updated",
    targetType: "meeting",
    targetId: id,
    targetLabel: d.title,
    summary: `"${d.title}" хурлын мэдээлэл шинэчлэгдлээ`,
  });
  // Notify all targets of this meeting's assignments
  const targetRows = await db
    .selectDistinct({ userId: meetingAssignmentTargets.assigneeUserId })
    .from(meetingAssignmentTargets)
    .innerJoin(
      meetingAssignments,
      eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
    )
    .where(and(eq(meetingAssignments.meetingId, id), liveAssignment));

  void notifyMany({
    organizationId: orgId,
    userIds: targetRows.map((r) => r.userId),
    actorId: session.user.id,
    type:    "meeting_updated",
    title:   "Хурлын мэдээлэл шинэчлэгдлээ",
    body:    (actor) => `${actor} хурлын мэдээллийг шинэчлэв.`,
    link:    `/meetings/${id}`,
  });

  revalidatePath(`/meetings/${id}`);
  revalidatePath("/meetings");
  return { ok: true, data: undefined };
}

// ── addAssignment ──────────────────────────────────────────────

export async function addAssignment(
  raw: unknown,
): Promise<ActionResult<{ warning?: string }>> {
  const session = await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  const parsed = addAssignmentSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Оруулсан мэдээлэл буруу байна.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }
  const d = parsed.data;

  // Verify meeting belongs to org
  const [meeting] = await db
    .select({ id: meetings.id })
    .from(meetings)
    .where(and(eq(meetings.id, d.meetingId), eq(meetings.organizationId, orgId), liveMeeting))
    .limit(1);
  if (!meeting) return { ok: false, error: "Хурал олдсонгүй." };

  // Resolve recipients → deduplicated user targets
  type TargetEntry = {
    assigneeUserId: string;
    sourceType: string;
    sourcePositionId: string | null;
  };
  const targetMap = new Map<string, TargetEntry>();

  // Batch-resolve all recipients with two queries instead of one per recipient
  const positionRecipients = d.recipients.filter((r) => r.type === "position");
  const userRecipients     = d.recipients.filter((r) => r.type === "user");

  let skippedUserCount = 0;

  if (positionRecipients.length > 0) {
    const positionIds = positionRecipients.map((r) => r.id);
    const allPositionUsers = await withOrg(orgId, (tx) => tx
      .selectDistinct({
        userId:        userOrgUnits.userId,
        positionId:    userOrgUnits.positionId,
        profileStatus: employeeProfiles.profileStatus,
      })
      .from(userOrgUnits)
      .innerJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
      .innerJoin(users, eq(userOrgUnits.userId, users.id))
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          inArray(userOrgUnits.positionId, positionIds),
          eq(orgUnits.organizationId, orgId),
          eq(users.isActive, true),
        ),
      ));
    const positionUsers = allPositionUsers.filter(
      (u) => !u.profileStatus || u.profileStatus === "active",
    );
    const skippedPositionUserIds = new Set(
      allPositionUsers
        .filter((u) => u.profileStatus && u.profileStatus !== "active")
        .map((u) => u.userId),
    );
    skippedUserCount += skippedPositionUserIds.size;

    const byPosition = new Map<string, string[]>();
    for (const { userId, positionId } of positionUsers) {
      if (!positionId) continue;
      if (!byPosition.has(positionId)) byPosition.set(positionId, []);
      byPosition.get(positionId)!.push(userId);
    }
    for (const r of positionRecipients) {
      for (const userId of byPosition.get(r.id) ?? []) {
        if (!targetMap.has(userId)) {
          targetMap.set(userId, { assigneeUserId: userId, sourceType: "position", sourcePositionId: r.id });
        }
      }
    }
  }

  if (userRecipients.length > 0) {
    const userIds = userRecipients.map((r) => r.id);
    const validUsers = await withOrg(orgId, (tx) => tx
      .select({ id: users.id })
      .from(users)
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          inArray(users.id, userIds),
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
          activeProfileFilter,
        )
      ));
    const validUserSet = new Set(validUsers.map((u) => u.id));
    skippedUserCount += userRecipients.length - validUserSet.size;
    for (const r of userRecipients) {
      if (validUserSet.has(r.id) && !targetMap.has(r.id)) {
        targetMap.set(r.id, { assigneeUserId: r.id, sourceType: "user", sourcePositionId: null });
      }
    }
  }

  const targetValues = [...targetMap.values()];
  if (targetValues.length === 0) {
    return { ok: false, error: "Хариуцагч олдсонгүй эсвэл тохирох эрх байхгүй." };
  }

  // Transaction: assignment + targets
  const created = await staleAsResult(() => db.transaction(async (tx) => {
    // MEET-004: the meeting must still be live (a concurrent soft delete wins)
    const [live] = await tx.select({ id: meetings.id }).from(meetings)
      .where(and(eq(meetings.id, d.meetingId), liveMeeting)).for("share");
    if (!live) throw new StaleStateError("Хурал устгагдсан байна.");
    const [a] = await tx
      .insert(meetingAssignments)
      .values({
        organizationId: orgId,
        meetingId:      d.meetingId,
        content:        d.content,
        dueDate:        d.dueDate || null,
        createdBy:      session.user.id,
      })
      .returning({ id: meetingAssignments.id });

    await tx
      .insert(meetingAssignmentTargets)
      .values(
        targetValues.map((t) => ({
          organizationId:   orgId,
          assignmentId:     a.id,
          assigneeUserId:   t.assigneeUserId,
          sourceType:       t.sourceType,
          sourcePositionId: t.sourcePositionId,
          status:           "assigned",
        })),
      )
      .onConflictDoNothing();

    return a;
  }));
  if (!created.ok) return created;
  const assignment = created.value;

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "meeting.assignment_added",
    targetType: "meeting",
    targetId: d.meetingId,
    summary: `Хурлын үүрэг ${targetValues.length} хүнд хуваарилагдлаа`,
    metadata: { assignmentId: assignment.id, recipientCount: targetValues.length },
  });
  // Notify each target (fire-and-forget)
  for (const t of targetValues) {
    void notify({
      organizationId: orgId,
      userId:         t.assigneeUserId,
      actorId:        session.user.id,
      type:           "meeting_assignment",
      title:          "Хурлын үүрэг хуваарилагдлаа",
      body:           (actor) => `${actor} танд хурлын үүрэг хуваарилав.`,
      link:           `/meetings/${d.meetingId}`,
    });
  }

  revalidatePath(`/meetings/${d.meetingId}`);
  const warning = skippedUserCount > 0
    ? `${skippedUserCount} ажилтан чөлөөтэй байсан тул хасагдсан.`
    : undefined;
  return { ok: true, data: { warning } };
}

// ── updateAssignment ───────────────────────────────────────────

export async function updateAssignment(
  id: string,
  raw: unknown,
): Promise<ActionResult<void>> {
  const session = await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  const parsed = updateAssignmentSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Оруулсан мэдээлэл буруу байна.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }
  const d = parsed.data;

  const [existing] = await db
    .select({ id: meetingAssignments.id, meetingId: meetingAssignments.meetingId })
    .from(meetingAssignments)
    .innerJoin(meetings, and(eq(meetings.id, meetingAssignments.meetingId), liveMeeting))
    .where(
      and(eq(meetingAssignments.id, id), eq(meetingAssignments.organizationId, orgId), liveAssignment),
    )
    .limit(1);
  if (!existing) return { ok: false, error: "Үүрэг олдсонгүй." };

  await db
    .update(meetingAssignments)
    .set({ content: d.content, dueDate: d.dueDate || null, updatedAt: new Date() })
    .where(and(eq(meetingAssignments.id, id), liveAssignment));

  // Notify all targets of this assignment
  const targetRows = await db
    .select({ userId: meetingAssignmentTargets.assigneeUserId })
    .from(meetingAssignmentTargets)
    .where(eq(meetingAssignmentTargets.assignmentId, id));

  void notifyMany({
    organizationId: orgId,
    userIds: targetRows.map((r) => r.userId),
    actorId: session.user.id,
    type:    "meeting_assignment_updated",
    title:   "Хурлын үүрэг шинэчлэгдлээ",
    body:    (actor) => `${actor} хурлын үүргийг шинэчлэв.`,
    link:    `/meetings/${existing.meetingId}`,
  });

  revalidatePath(`/meetings/${existing.meetingId}`);
  return { ok: true, data: undefined };
}

// ── getMeetings ────────────────────────────────────────────────

export async function getMeetings(): Promise<ActionResult<MeetingListItem[]>> {
  await requireModule("meetings");
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const perms = await getMyPermissions();
  const canViewAll = canViewAllMeetings(perms); // MEET-008: evaluators see every meeting too

  if (canViewAll) {
    const rows = await db
      .select({
        id:          meetings.id,
        title:       meetings.title,
        meetingDate: meetings.meetingDate,
        meetingNo:   meetings.meetingNo,
        note:        meetings.note,
        createdAt:   meetings.createdAt,
        assignmentCount: sql<string>`cast(count(distinct ${meetingAssignments.id}) as integer)`,
        targetCount:     sql<string>`cast(count(distinct ${meetingAssignmentTargets.id}) as integer)`,
        avgScore: sql<string | null>`ROUND(AVG(${meetingAssignmentTargets.score}) FILTER (WHERE ${evaluatedFilter}))::integer`,
        evaluatedCount: sql<string>`cast(count(distinct ${meetingAssignmentTargets.id}) FILTER (WHERE ${evaluatedFilter}) as integer)`,
      })
      .from(meetings)
      .leftJoin(meetingAssignments, and(eq(meetingAssignments.meetingId, meetings.id), liveAssignment))
      .leftJoin(
        meetingAssignmentTargets,
        eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
      )
      .where(and(eq(meetings.organizationId, orgId), liveMeeting))
      .groupBy(meetings.id)
      .orderBy(desc(meetings.meetingDate));

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        assignmentCount: Number(r.assignmentCount),
        targetCount:     Number(r.targetCount),
        avgScore:        r.avgScore !== null ? Number(r.avgScore) : null,
        evaluatedCount:  Number(r.evaluatedCount),
      })),
    };
  }

  // Others: meetings where the user is a target or the delegated specialist (MEET-001)
  const myMeetingIdRows = await db
    .selectDistinct({ meetingId: meetingAssignments.meetingId })
    .from(meetingAssignmentTargets)
    .innerJoin(
      meetingAssignments,
      eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
    )
    .innerJoin(meetings, and(eq(meetings.id, meetingAssignments.meetingId), liveMeeting))
    .where(and(
      liveAssignment,
      or(
        eq(meetingAssignmentTargets.assigneeUserId, session.user.id),
        eq(meetingAssignmentTargets.delegatedToUserId, session.user.id),
      ),
    ));

  const myIds = myMeetingIdRows.map((r) => r.meetingId);
  if (myIds.length === 0) return { ok: true, data: [] };

  const rows = await db
    .select({
      id:          meetings.id,
      title:       meetings.title,
      meetingDate: meetings.meetingDate,
      meetingNo:   meetings.meetingNo,
      note:        meetings.note,
      createdAt:   meetings.createdAt,
      assignmentCount: sql<string>`cast(count(distinct ${meetingAssignments.id}) as integer)`,
      targetCount:     sql<string>`cast(count(distinct ${meetingAssignmentTargets.id}) as integer)`,
      // MEET-002: a non-manager's average covers only their own targets, not colleagues' scores
      // Q-04: evaluated targets only
      avgScore: sql<string | null>`ROUND(AVG(${meetingAssignmentTargets.score}) FILTER (WHERE ${evaluatedFilter} AND ${meetingAssignmentTargets.assigneeUserId} = ${session.user.id}))::integer`,
      evaluatedCount: sql<string>`cast(count(distinct ${meetingAssignmentTargets.id}) FILTER (WHERE ${evaluatedFilter} AND ${meetingAssignmentTargets.assigneeUserId} = ${session.user.id}) as integer)`,
    })
    .from(meetings)
    .leftJoin(meetingAssignments, and(eq(meetingAssignments.meetingId, meetings.id), liveAssignment))
    .leftJoin(
      meetingAssignmentTargets,
      eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
    )
    .where(and(eq(meetings.organizationId, orgId), inArray(meetings.id, myIds), liveMeeting))
    .groupBy(meetings.id)
    .orderBy(desc(meetings.meetingDate));

  return {
    ok: true,
    data: rows.map((r) => ({
      ...r,
      assignmentCount: Number(r.assignmentCount),
      targetCount:     Number(r.targetCount),
      avgScore:        r.avgScore !== null ? Number(r.avgScore) : null,
      evaluatedCount:  Number(r.evaluatedCount),
    })),
  };
}

// ── getMeetingById ─────────────────────────────────────────────

export async function getMeetingById(
  id: string,
): Promise<ActionResult<MeetingDetail>> {
  await requireModule("meetings");
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const perms = await getMyPermissions();
  const canViewAll = canViewAllMeetings(perms); // MEET-008

  const [meeting] = await db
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
    .where(and(eq(meetings.id, id), eq(meetings.organizationId, orgId), liveMeeting))
    .limit(1);

  if (!meeting) return { ok: false, error: "Хурал олдсонгүй." };

  // Access check: managers/evaluators see all; others must be a target or its delegated specialist (MEET-001)
  if (!canViewAll) {
    const [target] = await db
      .select({ id: meetingAssignmentTargets.id })
      .from(meetingAssignmentTargets)
      .innerJoin(
        meetingAssignments,
        eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
      )
      .where(
        and(
          eq(meetingAssignments.meetingId, id),
          liveAssignment,
          or(
            eq(meetingAssignmentTargets.assigneeUserId, session.user.id),
            eq(meetingAssignmentTargets.delegatedToUserId, session.user.id),
          ),
        ),
      )
      .limit(1);
    if (!target) return { ok: false, error: "FORBIDDEN" };
  }

  const assignmentRows = await db
    .select()
    .from(meetingAssignments)
    .where(and(eq(meetingAssignments.meetingId, id), liveAssignment))
    .orderBy(meetingAssignments.createdAt);

  if (assignmentRows.length === 0) {
    return { ok: true, data: { ...meeting, assignments: [] } };
  }

  const assignmentIds = assignmentRows.map((a) => a.id);
  const assigneeUser   = alias(users, "assignee_user");
  const delegatedUser  = alias(users, "delegated_user");

  const targetRows = await db
    .select({
      id:                   meetingAssignmentTargets.id,
      assignmentId:         meetingAssignmentTargets.assignmentId,
      assigneeUserId:       meetingAssignmentTargets.assigneeUserId,
      assigneeLastName:     assigneeUser.lastName,
      assigneeFirstName:    assigneeUser.firstName,
      sourceType:           meetingAssignmentTargets.sourceType,
      sourcePositionId:     meetingAssignmentTargets.sourcePositionId,
      status:               meetingAssignmentTargets.status,
      fulfillmentText:      meetingAssignmentTargets.fulfillmentText,
      submittedAt:          meetingAssignmentTargets.submittedAt,
      score:                meetingAssignmentTargets.score,
      evalNote:             meetingAssignmentTargets.evalNote,
      evaluatedAt:          meetingAssignmentTargets.evaluatedAt,
      delegatedToUserId:    meetingAssignmentTargets.delegatedToUserId,
      delegatedToLastName:  delegatedUser.lastName,
      delegatedToFirstName: delegatedUser.firstName,
      editAllowed:          meetingAssignmentTargets.editAllowed,
      createdAt:            meetingAssignmentTargets.createdAt,
    })
    .from(meetingAssignmentTargets)
    .innerJoin(assigneeUser, eq(meetingAssignmentTargets.assigneeUserId, assigneeUser.id))
    .leftJoin(delegatedUser, eq(meetingAssignmentTargets.delegatedToUserId, delegatedUser.id))
    .where(and(
      inArray(meetingAssignmentTargets.assignmentId, assignmentIds),
      // MEET-002: a non-manager sees only their own (or delegated-to-them) targets —
      // never colleagues' fulfillment text, scores or evaluation notes. Evaluators see all.
      canViewAll
        ? undefined
        : or(
            eq(meetingAssignmentTargets.assigneeUserId, session.user.id),
            eq(meetingAssignmentTargets.delegatedToUserId, session.user.id),
          ),
    ))
    .orderBy(meetingAssignmentTargets.createdAt);

  const byAssignment = new Map<string, AssignmentTarget[]>();
  for (const t of targetRows) {
    if (!byAssignment.has(t.assignmentId)) byAssignment.set(t.assignmentId, []);
    byAssignment.get(t.assignmentId)!.push(t);
  }

  const assignments: AssignmentDetail[] = assignmentRows.map((a) => ({
    id:        a.id,
    meetingId: a.meetingId,
    content:   a.content,
    dueDate:   a.dueDate,
    createdBy: a.createdBy,
    createdAt: a.createdAt,
    targets:   byAssignment.get(a.id) ?? [],
  }));

  return { ok: true, data: { ...meeting, assignments } };
}

// ── deleteMeeting ──────────────────────────────────────────────

export async function deleteMeeting(id: string): Promise<ActionResult<void>> {
  const session = await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  // MEET-004 / Q-45: soft delete; refused while any (live) assignment has an evaluated score.
  // The meeting row lock (FOR UPDATE) conflicts with evaluateTarget's FOR SHARE, so the
  // "no evaluated scores" check cannot race a concurrent evaluation.
  const outcome = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: meetings.id, title: meetings.title })
      .from(meetings)
      .where(and(eq(meetings.id, id), eq(meetings.organizationId, orgId), liveMeeting))
      .for("update");
    if (!existing) return { ok: false as const, error: "Хурал олдсонгүй." };

    const targetRows = await tx
      .select({ userId: meetingAssignmentTargets.assigneeUserId, status: meetingAssignmentTargets.status })
      .from(meetingAssignmentTargets)
      .innerJoin(meetingAssignments, eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id))
      .where(and(eq(meetingAssignments.meetingId, id), liveAssignment));

    const deletable = checkDeletable(targetRows.filter((t) => t.status === "evaluated").length, "meeting");
    if (!deletable.ok) return deletable;

    await tx
      .update(meetings)
      .set({ deletedAt: new Date(), deletedBy: session.user.id, updatedAt: new Date() })
      .where(eq(meetings.id, id));
    return { ok: true as const, title: existing.title, userIds: [...new Set(targetRows.map((t) => t.userId))] };
  });
  if (!outcome.ok) return { ok: false, error: outcome.error };

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "meeting.deleted",
    targetType: "meeting",
    targetId: id,
    targetLabel: outcome.title,
    summary: `"${outcome.title}" хурал устгагдлаа`,
    metadata: { softDelete: true, targetCount: outcome.userIds.length },
  });
  void notifyMany({
    organizationId: orgId,
    userIds: outcome.userIds,
    actorId: session.user.id,
    type:    "meeting_deleted",
    title:   "Хурал устгагдлаа",
    body:    (actor) => `${actor} "${outcome.title}" хурлыг устгав. Холбогдох үүргүүд хаагдсан.`,
    link:    "/meetings",
  });

  revalidatePath("/meetings");
  revalidatePath("/meetings");
  return { ok: true, data: undefined };
}

// ── deleteAssignment ───────────────────────────────────────────

export async function deleteAssignment(id: string): Promise<ActionResult<void>> {
  const session = await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  // MEET-004: soft delete (like meetings); refused while a target has an evaluated score.
  const outcome = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: meetingAssignments.id, meetingId: meetingAssignments.meetingId })
      .from(meetingAssignments)
      .innerJoin(meetings, and(eq(meetings.id, meetingAssignments.meetingId), liveMeeting))
      .where(and(eq(meetingAssignments.id, id), eq(meetingAssignments.organizationId, orgId), liveAssignment))
      .for("update", { of: meetingAssignments });
    if (!existing) return { ok: false as const, error: "Үүрэг олдсонгүй." };

    const targetRows = await tx
      .select({ userId: meetingAssignmentTargets.assigneeUserId, status: meetingAssignmentTargets.status })
      .from(meetingAssignmentTargets)
      .where(eq(meetingAssignmentTargets.assignmentId, id));

    const deletable = checkDeletable(targetRows.filter((t) => t.status === "evaluated").length, "assignment");
    if (!deletable.ok) return deletable;

    await tx
      .update(meetingAssignments)
      .set({ deletedAt: new Date(), deletedBy: session.user.id, updatedAt: new Date() })
      .where(eq(meetingAssignments.id, id));
    return { ok: true as const, meetingId: existing.meetingId, userIds: targetRows.map((t) => t.userId) };
  });
  if (!outcome.ok) return { ok: false, error: outcome.error };

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "meeting.assignment_deleted",
    targetType: "meeting",
    targetId: outcome.meetingId,
    summary: `Хурлын үүрэг устгагдлаа`,
    metadata: { assignmentId: id, softDelete: true, targetCount: outcome.userIds.length },
  });
  void notifyMany({
    organizationId: orgId,
    userIds: outcome.userIds,
    actorId: session.user.id,
    type:    "meeting_assignment_deleted",
    title:   "Хурлын үүрэг устгагдлаа",
    body:    (actor) => `${actor} хурлын үүргийг устгав.`,
    link:    `/meetings/${outcome.meetingId}`,
  });

  revalidatePath(`/meetings/${outcome.meetingId}`);
  revalidatePath("/meetings");
  return { ok: true, data: undefined };
}

// ── addTargets ─────────────────────────────────────────────────
// Adds recipients to an EXISTING assignment. Requires meeting:manage.
// Assignee who already has a target is skipped (onConflictDoNothing).

export async function addTargets(
  assignmentId: string,
  raw: unknown,
): Promise<ActionResult<{ warning?: string }>> {
  const session = await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  const parsed = addTargetsSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      ok: false,
      error: "Оруулсан мэдээлэл буруу байна.",
      fieldErrors: zodFieldErrors(parsed.error.issues),
    };
  }

  const [assignment] = await db
    .select({ id: meetingAssignments.id, meetingId: meetingAssignments.meetingId })
    .from(meetingAssignments)
    .innerJoin(meetings, and(eq(meetings.id, meetingAssignments.meetingId), liveMeeting))
    .where(and(eq(meetingAssignments.id, assignmentId), eq(meetingAssignments.organizationId, orgId), liveAssignment))
    .limit(1);
  if (!assignment) return { ok: false, error: "Үүрэг олдсонгүй." };

  type TargetEntry = {
    assigneeUserId: string;
    sourceType: string;
    sourcePositionId: string | null;
  };
  const targetMap = new Map<string, TargetEntry>();

  const d = parsed.data;
  const positionRecipients = d.recipients.filter((r) => r.type === "position");
  const userRecipients     = d.recipients.filter((r) => r.type === "user");

  let skippedUserCount = 0;

  if (positionRecipients.length > 0) {
    const positionIds = positionRecipients.map((r) => r.id);
    const allPositionUsers = await withOrg(orgId, (tx) => tx
      .selectDistinct({
        userId:        userOrgUnits.userId,
        positionId:    userOrgUnits.positionId,
        profileStatus: employeeProfiles.profileStatus,
      })
      .from(userOrgUnits)
      .innerJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
      .innerJoin(users, eq(userOrgUnits.userId, users.id))
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          inArray(userOrgUnits.positionId, positionIds),
          eq(orgUnits.organizationId, orgId),
          eq(users.isActive, true),
        ),
      ));
    const positionUsers = allPositionUsers.filter(
      (u) => !u.profileStatus || u.profileStatus === "active",
    );
    const skippedPositionUserIds = new Set(
      allPositionUsers
        .filter((u) => u.profileStatus && u.profileStatus !== "active")
        .map((u) => u.userId),
    );
    skippedUserCount += skippedPositionUserIds.size;

    const byPosition = new Map<string, string[]>();
    for (const { userId, positionId } of positionUsers) {
      if (!positionId) continue;
      if (!byPosition.has(positionId)) byPosition.set(positionId, []);
      byPosition.get(positionId)!.push(userId);
    }
    for (const r of positionRecipients) {
      for (const userId of byPosition.get(r.id) ?? []) {
        if (!targetMap.has(userId)) {
          targetMap.set(userId, { assigneeUserId: userId, sourceType: "position", sourcePositionId: r.id });
        }
      }
    }
  }

  if (userRecipients.length > 0) {
    const userIds = userRecipients.map((r) => r.id);
    const validUsers = await withOrg(orgId, (tx) => tx
      .select({ id: users.id })
      .from(users)
      .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
      .where(
        and(
          inArray(users.id, userIds),
          eq(users.organizationId, orgId),
          eq(users.isActive, true),
          activeProfileFilter,
        )
      ));
    const validUserSet = new Set(validUsers.map((u) => u.id));
    skippedUserCount += userRecipients.length - validUserSet.size;
    for (const r of userRecipients) {
      if (validUserSet.has(r.id) && !targetMap.has(r.id)) {
        targetMap.set(r.id, { assigneeUserId: r.id, sourceType: "user", sourcePositionId: null });
      }
    }
  }

  const targetValues = [...targetMap.values()];
  if (targetValues.length === 0) {
    return { ok: false, error: "Хариуцагч олдсонгүй эсвэл тохирох хүн байхгүй." };
  }

  // MEET-004: insert only while the assignment and meeting are still live (a concurrent soft delete wins)
  const inserted = await staleAsResult(() => db.transaction(async (tx) => {
    const [live] = await tx.select({ id: meetingAssignments.id }).from(meetingAssignments)
      .innerJoin(meetings, eq(meetings.id, meetingAssignments.meetingId))
      .where(and(eq(meetingAssignments.id, assignmentId), liveAssignment, liveMeeting))
      .for("share");
    if (!live) throw new StaleStateError("Хурал эсвэл үүрэг устгагдсан байна.");
    await tx
      .insert(meetingAssignmentTargets)
      .values(
        targetValues.map((t) => ({
          organizationId:   orgId,
          assignmentId:     assignmentId,
          assigneeUserId:   t.assigneeUserId,
          sourceType:       t.sourceType,
          sourcePositionId: t.sourcePositionId,
          status:           "assigned",
        })),
      )
      .onConflictDoNothing();
  }));
  if (!inserted.ok) return inserted;

  for (const t of targetValues) {
    void notify({
      organizationId: orgId,
      userId:         t.assigneeUserId,
      actorId:        session.user.id,
      type:           "meeting_assignment",
      title:          "Хурлын үүрэг хуваарилагдлаа",
      body:           (actor) => `${actor} танд хурлын үүрэг хуваарилав.`,
      link:           `/meetings/${assignment.meetingId}`,
    });
  }

  revalidatePath(`/meetings/${assignment.meetingId}`);
  const warning = skippedUserCount > 0
    ? `${skippedUserCount} ажилтан чөлөөтэй байсан тул хасагдсан.`
    : undefined;
  return { ok: true, data: { warning } };
}

// ── getOrgPositions (for assignment form) ──────────────────────

export async function getOrgPositions(): Promise<OrgPositionOption[]> {
  await requireModule("meetings");
  const orgId = await getSessionOrgId();
  const perms = await getMyPermissions();
  if (!canManageMeetings(perms)) return [];

  return db
    .select({ id: positions.id, name: positions.name })
    .from(positions)
    .where(eq(positions.organizationId, orgId))
    .orderBy(positions.sortOrder, positions.name);
}

// ── getOrgActiveUsers (for assignment form) ────────────────────

export async function getOrgActiveUsers(): Promise<OrgUserOption[]> {
  await requireModule("meetings");
  const orgId = await getSessionOrgId();
  const perms = await getMyPermissions();
  if (!canManageMeetings(perms)) return [];

  const primaryUou = alias(userOrgUnits, "primary_uou");

  const rows = await withOrg(orgId, (tx) => tx
    .select({
      id:             users.id,
      lastName:       users.lastName,
      firstName:      users.firstName,
      unitOrderIndex: orgUnits.orderIndex,
      posSortOrder:   positions.sortOrder,
    })
    .from(users)
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .leftJoin(primaryUou, and(eq(primaryUou.userId, users.id), eq(primaryUou.isPrimary, true)))
    .leftJoin(orgUnits, eq(primaryUou.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(primaryUou.positionId, positions.id))
    .where(
      and(
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        activeProfileFilter,
      )
    ));

  const seen = new Set<string>();
  return sortByUnitPosition(rows)
    .filter((r) => !seen.has(r.id) && seen.add(r.id) as unknown as boolean)
    .map(({ id, lastName, firstName }) => ({ id, lastName, firstName }));
}

// ── getOrgUsersForDelegation ───────────────────────────────────
// No special permission needed — any org member can delegate to a colleague.

export async function getOrgUsersForDelegation(): Promise<OrgUserOption[]> {
  await requireModule("meetings");
  const session = await requireSession();
  const orgId   = await getSessionOrgId();

  const myUnitRows = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(eq(userOrgUnits.userId, session.user.id));

  const myUnitIds = myUnitRows.map((r) => r.orgUnitId);
  if (myUnitIds.length === 0) return [];

  const primaryUou = alias(userOrgUnits, "primary_uou");

  const rows = await withOrg(orgId, (tx) => tx
    .selectDistinctOn([users.id], {
      id:             users.id,
      lastName:       users.lastName,
      firstName:      users.firstName,
      unitOrderIndex: orgUnits.orderIndex,
      posSortOrder:   positions.sortOrder,
    })
    .from(userOrgUnits)
    .innerJoin(users, eq(userOrgUnits.userId, users.id))
    .leftJoin(employeeProfiles, eq(employeeProfiles.userId, users.id))
    .leftJoin(primaryUou, and(eq(primaryUou.userId, users.id), eq(primaryUou.isPrimary, true)))
    .leftJoin(orgUnits, eq(primaryUou.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(primaryUou.positionId, positions.id))
    .where(
      and(
        inArray(userOrgUnits.orgUnitId, myUnitIds),
        eq(users.organizationId, orgId),
        eq(users.isActive, true),
        ne(users.id, session.user.id),
        activeProfileFilter,
      ),
    )
    .orderBy(users.id));

  return sortByUnitPosition(rows)
    .map(({ id, lastName, firstName }) => ({ id, lastName, firstName }));
}

// ── writeFulfillment ───────────────────────────────────────────
// Assignee OR the delegated specialist may write/overwrite fulfillment text.
// Status stays "assigned" (draft phase). Locked once "evaluated".

export async function writeFulfillment(
  targetId: string,
  raw: unknown,
): Promise<ActionResult<void>> {
  await requireModule("meetings");
  const session = await requireSession();
  const orgId   = await getSessionOrgId();

  const parsed = writeFulfillmentSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const [target] = await db
    .select({
      id:                meetingAssignmentTargets.id,
      assigneeUserId:    meetingAssignmentTargets.assigneeUserId,
      delegatedToUserId: meetingAssignmentTargets.delegatedToUserId,
      status:            meetingAssignmentTargets.status,
      editAllowed:       meetingAssignmentTargets.editAllowed,
      assignmentId:      meetingAssignmentTargets.assignmentId,
      evaluatedBy:       meetingAssignmentTargets.evaluatedBy,
    })
    .from(meetingAssignmentTargets)
    // MEET-004: a target of a deleted assignment/meeting is gone for every action
    .innerJoin(meetingAssignments, and(eq(meetingAssignments.id, meetingAssignmentTargets.assignmentId), liveAssignment))
    .innerJoin(meetings, and(eq(meetings.id, meetingAssignments.meetingId), liveMeeting))
    .where(and(eq(meetingAssignmentTargets.id, targetId), eq(meetingAssignmentTargets.organizationId, orgId)))
    .limit(1);

  if (!target) return { ok: false, error: "Target олдсонгүй." };

  const isDelegated = target.delegatedToUserId === session.user.id;
  const writeMode = resolveWriteMode({
    sessionUserId: session.user.id,
    assigneeUserId: target.assigneeUserId,
    delegatedToUserId: target.delegatedToUserId,
    status: target.status,
    editAllowed: target.editAllowed,
  });
  if (!writeMode.ok && writeMode.reason === "forbidden") return { ok: false, error: writeMode.error };

  const [assignment] = await db
    .select({ meetingId: meetingAssignments.meetingId, createdBy: meetingAssignments.createdBy })
    .from(meetingAssignments)
    .where(eq(meetingAssignments.id, target.assignmentId))
    .limit(1);

  const link = `/meetings/${assignment?.meetingId}`;

  if (writeMode.ok && writeMode.mode === "draft") {
    // Normal draft write — no status change, no eval invalidation
    const draft = await staleAsResult(async () => expectTransitioned(await db
      .update(meetingAssignmentTargets)
      .set({ fulfillmentText: parsed.data.text, updatedAt: new Date() })
      .where(and(eq(meetingAssignmentTargets.id, targetId), eq(meetingAssignmentTargets.status, "assigned")))
      .returning({ id: meetingAssignmentTargets.id })));
    if (!draft.ok) return draft;

    if (assignment && isDelegated) {
      void notify({
        organizationId: orgId,
        userId:         target.assigneeUserId,
        actorId:        session.user.id,
        type:           "meeting_fulfillment_written",
        title:          "Биелэлт бичигдлээ",
        body:           (actor) => `${actor} таны үүргийн биелэлтийг бичив.`,
        link,
      });
    }
  } else if (writeMode.ok && writeMode.mode === "reedit") {
    // Re-edit after evaluation: invalidate eval, revert to submitted, consume edit slot.
    const reedit = await staleAsResult(() => db.transaction(async (tx) => {
      expectTransitioned(await tx
        .update(meetingAssignmentTargets)
        .set({
          fulfillmentText: parsed.data.text,
          status:          "submitted",
          score:           null,
          evalNote:        null,
          evaluatedBy:     null,
          // KPI-005: evaluated_at stays as the first-evaluation anchor, so re-edit + re-evaluate
          // does not move the score into another KPI period.
          editAllowed:     false,
          updatedAt:       new Date(),
        })
        .where(and(
          eq(meetingAssignmentTargets.id, targetId),
          eq(meetingAssignmentTargets.status, "evaluated"),
          eq(meetingAssignmentTargets.editAllowed, true),
        ))
        .returning({ id: meetingAssignmentTargets.id }));
    }));
    if (!reedit.ok) return reedit;

    // Notify evaluator that evaluation was invalidated
    if (target.evaluatedBy) {
      void notify({
        organizationId: orgId,
        userId:         target.evaluatedBy,
        actorId:        session.user.id,
        type:           "meeting_eval_invalidated",
        title:          "Биелэлт засагдлаа — үнэлгээ хүчингүй",
        body:           (actor) => `${actor} биелэлтийг дахин засав. Үнэлгээ хүчингүй боллоо.`,
        link,
      });
    }
    // Notify assignment creator
    if (assignment) {
      void notify({
        organizationId: orgId,
        userId:         assignment.createdBy,
        actorId:        session.user.id,
        type:           "meeting_eval_invalidated",
        title:          "Биелэлт засагдлаа — үнэлгээ хүчингүй",
        body:           (actor) => `${actor} биелэлтийг дахин засав. Дахин үнэлгээ хийнэ үү.`,
        link,
      });
    }
  } else {
    return { ok: false, error: "Энэ төлөвт байгаа биелэлтийг засах боломжгүй." };
  }

  revalidatePath(link);
  return { ok: true, data: undefined };
}

// ── delegateFulfillment ────────────────────────────────────────
// Assignee delegates fulfillment writing to a specialist.
// Only the assignee can delegate; status must be "assigned".

export async function delegateFulfillment(
  targetId: string,
  raw: unknown,
): Promise<ActionResult<void>> {
  await requireModule("meetings");
  const session = await requireSession();
  const orgId   = await getSessionOrgId();

  const parsed = delegateFulfillmentSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const [target] = await db
    .select({
      id:             meetingAssignmentTargets.id,
      assigneeUserId: meetingAssignmentTargets.assigneeUserId,
      status:         meetingAssignmentTargets.status,
      assignmentId:   meetingAssignmentTargets.assignmentId,
    })
    .from(meetingAssignmentTargets)
    // MEET-004: a target of a deleted assignment/meeting is gone for every action
    .innerJoin(meetingAssignments, and(eq(meetingAssignments.id, meetingAssignmentTargets.assignmentId), liveAssignment))
    .innerJoin(meetings, and(eq(meetings.id, meetingAssignments.meetingId), liveMeeting))
    .where(and(eq(meetingAssignmentTargets.id, targetId), eq(meetingAssignmentTargets.organizationId, orgId)))
    .limit(1);

  if (!target) return { ok: false, error: "Target олдсонгүй." };
  if (target.assigneeUserId !== session.user.id) return { ok: false, error: "Зөвхөн хариуцагч өөрөө даатгах эрхтэй." };
  if (target.status !== "assigned") return { ok: false, error: "Энэ төлөвт байгаа target-д даатгах боломжгүй." };

  const specialistId = parsed.data.specialistUserId;
  if (specialistId === session.user.id) return { ok: false, error: "Өөртөө даатгах боломжгүй." };

  // Verify specialist belongs to org and is active
  const [specialist] = await db
    .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
    .from(users)
    .where(and(eq(users.id, specialistId), eq(users.organizationId, orgId), eq(users.isActive, true)))
    .limit(1);
  if (!specialist) return { ok: false, error: "Сонгосон хэрэглэгч олдсонгүй." };

  // Verify specialist is in the same org unit as the delegator
  const myUnitRows = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(eq(userOrgUnits.userId, session.user.id));
  const myUnitIds = myUnitRows.map((r) => r.orgUnitId);
  if (myUnitIds.length === 0) {
    return { ok: false, error: "Та нэгжид бүртгэлгүй байна. Даатгах боломжгүй." };
  }
  const [inUnit] = await db
    .select({ orgUnitId: userOrgUnits.orgUnitId })
    .from(userOrgUnits)
    .where(
      and(
        eq(userOrgUnits.userId, specialistId),
        inArray(userOrgUnits.orgUnitId, myUnitIds),
      ),
    )
    .limit(1);
  if (!inUnit) return { ok: false, error: "Мэргэжилтэн таны харьяа нэгжид байхгүй байна." };

  const delegated = await staleAsResult(async () => expectTransitioned(await db
    .update(meetingAssignmentTargets)
    .set({ delegatedToUserId: specialistId, updatedAt: new Date() })
    .where(and(eq(meetingAssignmentTargets.id, targetId), eq(meetingAssignmentTargets.status, "assigned")))
    .returning({ id: meetingAssignmentTargets.id })));
  if (!delegated.ok) return delegated;

  const [assignment] = await db
    .select({ meetingId: meetingAssignments.meetingId })
    .from(meetingAssignments)
    .where(eq(meetingAssignments.id, target.assignmentId))
    .limit(1);

  // Notify specialist
  void notify({
    organizationId: orgId,
    userId:         specialistId,
    actorId:        session.user.id,
    type:           "meeting_fulfillment_delegated",
    title:          "Биелэлт бичих үүрэг даатгагдлаа",
    body:           (actor) => `${actor} биелэлт бичихийг танд даатгав.`,
    link:           `/meetings/${assignment?.meetingId}`,
  });

  revalidatePath(`/meetings/${assignment?.meetingId}`);
  return { ok: true, data: undefined };
}

// ── submitFulfillment ──────────────────────────────────────────
// Assignee submits — signals fulfillment is ready for evaluation.
// Requires non-empty fulfillment text. Only assignee can submit.

export async function submitFulfillment(
  targetId: string,
): Promise<ActionResult<void>> {
  await requireModule("meetings");
  const session = await requireSession();
  const orgId   = await getSessionOrgId();

  const [target] = await db
    .select({
      id:              meetingAssignmentTargets.id,
      assigneeUserId:  meetingAssignmentTargets.assigneeUserId,
      status:          meetingAssignmentTargets.status,
      fulfillmentText: meetingAssignmentTargets.fulfillmentText,
      assignmentId:    meetingAssignmentTargets.assignmentId,
    })
    .from(meetingAssignmentTargets)
    // MEET-004: a target of a deleted assignment/meeting is gone for every action
    .innerJoin(meetingAssignments, and(eq(meetingAssignments.id, meetingAssignmentTargets.assignmentId), liveAssignment))
    .innerJoin(meetings, and(eq(meetings.id, meetingAssignments.meetingId), liveMeeting))
    .where(and(eq(meetingAssignmentTargets.id, targetId), eq(meetingAssignmentTargets.organizationId, orgId)))
    .limit(1);

  if (!target) return { ok: false, error: "Target олдсонгүй." };
  const submitCheck = checkSubmit({
    sessionUserId: session.user.id,
    assigneeUserId: target.assigneeUserId,
    status: target.status,
    fulfillmentText: target.fulfillmentText,
  });
  if (!submitCheck.ok) return { ok: false, error: submitCheck.error };

  const [assignment] = await db
    .select({ meetingId: meetingAssignments.meetingId, createdBy: meetingAssignments.createdBy })
    .from(meetingAssignments)
    .where(eq(meetingAssignments.id, target.assignmentId))
    .limit(1);

  const submitted = await staleAsResult(async () => expectTransitioned(await db
    .update(meetingAssignmentTargets)
    .set({ status: "submitted", submittedAt: new Date(), updatedAt: new Date() })
    .where(and(eq(meetingAssignmentTargets.id, targetId), eq(meetingAssignmentTargets.status, "assigned")))
    .returning({ id: meetingAssignmentTargets.id })));
  if (!submitted.ok) return submitted;

  // Notify assignment creator
  if (assignment) {
    void notify({
      organizationId: orgId,
      userId:         assignment.createdBy,
      actorId:        session.user.id,
      type:           "meeting_fulfillment_submitted",
      title:          "Биелэлт илгээгдлээ",
      body:           (actor) => `${actor} хурлын үүргийн биелэлтийг илгээлээ.`,
      link:           `/meetings/${assignment.meetingId}`,
    });
  }

  revalidatePath(`/meetings/${assignment?.meetingId}`);
  return { ok: true, data: undefined };
}

// ── evaluateTarget ─────────────────────────────────────────────
// Requires meeting:evaluate. Target must be "submitted".
// Can be called again to revise score (re-evaluation allowed).

export async function evaluateTarget(
  targetId: string,
  raw: unknown,
): Promise<ActionResult<void>> {
  const session = await requirePermission("meeting:evaluate");
  const orgId   = await getSessionOrgId();

  const parsed = evaluateTargetSchema.safeParse(raw);
  if (!parsed.success) {
    return { ok: false, error: "Оруулсан мэдээлэл буруу байна.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const [target] = await db
    .select({
      id:                meetingAssignmentTargets.id,
      assigneeUserId:    meetingAssignmentTargets.assigneeUserId,
      delegatedToUserId: meetingAssignmentTargets.delegatedToUserId,
      status:            meetingAssignmentTargets.status,
      updatedAt:         meetingAssignmentTargets.updatedAt,
      assignmentId:      meetingAssignmentTargets.assignmentId,
    })
    .from(meetingAssignmentTargets)
    // MEET-004: a target of a deleted assignment/meeting is gone for every action
    .innerJoin(meetingAssignments, and(eq(meetingAssignments.id, meetingAssignmentTargets.assignmentId), liveAssignment))
    .innerJoin(meetings, and(eq(meetings.id, meetingAssignments.meetingId), liveMeeting))
    .where(and(eq(meetingAssignmentTargets.id, targetId), eq(meetingAssignmentTargets.organizationId, orgId)))
    .limit(1);

  if (!target) return { ok: false, error: "Target олдсонгүй." };
  // Only submitted targets can be evaluated (re-evaluate if already evaluated)
  const evalCheck = checkEvaluate({
    status: target.status,
    evaluatorUserId: session.user.id,
    assigneeUserId: target.assigneeUserId,
    delegatedToUserId: target.delegatedToUserId, // MEET-007
  });
  if (!evalCheck.ok) return { ok: false, error: evalCheck.error };

  const isReEval = evalCheck.isReEval === true;

  // MEET-006: evaluate the state that was checked — a concurrent re-edit (evaluated → submitted) wins.
  const evaluated = await staleAsResult(() => db.transaction(async (tx) => {
    // MEET-004: lock the parents (FOR SHARE) so a concurrent soft delete cannot slip past "no evaluated scores"
    const [live] = await tx.select({ id: meetingAssignments.id }).from(meetingAssignments)
      .innerJoin(meetings, eq(meetings.id, meetingAssignments.meetingId))
      .where(and(eq(meetingAssignments.id, target.assignmentId), liveAssignment, liveMeeting))
      .for("share");
    if (!live) throw new StaleStateError("Хурал эсвэл үүрэг устгагдсан байна.");
    return expectTransitioned(await tx
    .update(meetingAssignmentTargets)
    .set({
      status:      "evaluated",
      score:       parsed.data.score,
      evalNote:    parsed.data.note || null,
      evaluatedBy: session.user.id,
      // KPI-005: the first evaluation date anchors the KPI period (re-evaluation keeps it)
      evaluatedAt: sql`coalesce(${meetingAssignmentTargets.evaluatedAt}, now())`,
      editAllowed: true,   // opens one re-edit slot for the assignee
      updatedAt:   new Date(),
    })
    .where(and(
      eq(meetingAssignmentTargets.id, targetId),
      eq(meetingAssignmentTargets.status, target.status),
      unchangedSince(meetingAssignmentTargets.updatedAt, target.updatedAt), // re-evaluate: second writer loses
    ))
    .returning({ id: meetingAssignmentTargets.id }));
  }));
  if (!evaluated.ok) return evaluated;

  void writeAuditLog({
    organizationId: orgId,
    actorUserId: session.user.id,
    actorName: session.user.name ?? null,
    action: "meeting.target_evaluated",
    targetType: "meeting_target",
    targetId: targetId,
    summary: isReEval
      ? `Хурлын үүргийн үнэлгээ шинэчлэгдлээ (оноо: ${parsed.data.score})`
      : `Хурлын үүрэг үнэлэгдлээ (оноо: ${parsed.data.score})`,
    metadata: { score: parsed.data.score, isReEval },
  });
  const [assignment] = await db
    .select({ meetingId: meetingAssignments.meetingId })
    .from(meetingAssignments)
    .where(eq(meetingAssignments.id, target.assignmentId))
    .limit(1);

  const link = `/meetings/${assignment?.meetingId}`;
  const notifyTitle = isReEval ? "Үнэлгээ шинэчлэгдлээ" : "Үнэлгээ ирлээ";
  const notifyBody  = isReEval
    ? (actor: string) => `${actor} таны биелэлтийн үнэлгээг шинэчлэв. Оноо: ${parsed.data.score}`
    : (actor: string) => `${actor} таны биелэлтийг үнэллээ. Оноо: ${parsed.data.score}`;

  // Notify assignee
  void notify({ organizationId: orgId, userId: target.assigneeUserId, actorId: session.user.id,
    type: "meeting_target_evaluated", title: notifyTitle, body: notifyBody, link });

  // Notify delegated specialist (if any, and different from assignee)
  if (target.delegatedToUserId && target.delegatedToUserId !== target.assigneeUserId) {
    void notify({ organizationId: orgId, userId: target.delegatedToUserId, actorId: session.user.id,
      type: "meeting_target_evaluated", title: notifyTitle, body: notifyBody, link });
  }

  revalidatePath(`/meetings/${assignment?.meetingId}`);
  return { ok: true, data: undefined };
}

// ── MeetingDashboardData ───────────────────────────────────────

export type MeetingDashboardData = {
  summary: {
    totalMeetings:    number;
    totalAssignments: number;
    totalTargets:     number;
    /** Q-04: зөвхөн үнэлэгдсэнүүдийн дундаж */
    avgScore:         number | null;
    evaluatedCount:   number;
    unevaluatedCount: number;
    overdueCount:     number;
  };
  statusBreakdown:   { status: string; label: string; count: number }[];
  monthlyTrend:      { month: string; meetingCount: number; avgScore: number | null }[];
  scoreDistribution: { range: string; count: number }[];
  /** Q-04: үнэлэгдсэн үүрэг ≥ TOP_PERFORMER_MIN_EVALUATED хүмүүс л орно. */
  topPerformers:     { userId: string; name: string; targetCount: number; evaluatedCount: number; avgScore: number | null }[];
  topPerformersMinEvaluated: number;
  units:             { id: string; name: string }[];
};

function emptyDashboard(
  units: { id: string; name: string }[],
): MeetingDashboardData {
  return {
    summary: {
      totalMeetings: 0, totalAssignments: 0, totalTargets: 0,
      avgScore: null, evaluatedCount: 0, unevaluatedCount: 0, overdueCount: 0,
    },
    statusBreakdown: [
      { status: "assigned",  label: "Хуваарилагдсан", count: 0 },
      { status: "submitted", label: "Илгээсэн",        count: 0 },
      { status: "evaluated", label: "Үнэлэгдсэн",      count: 0 },
    ],
    monthlyTrend: [],
    scoreDistribution: [
      { range: "F 0–59",   count: 0 },
      { range: "D 60–69",  count: 0 },
      { range: "C 70–79",  count: 0 },
      { range: "B 80–89",  count: 0 },
      { range: "A 90–100", count: 0 },
    ],
    topPerformers: [],
    topPerformersMinEvaluated: TOP_PERFORMER_MIN_EVALUATED,
    units,
  };
}

// ── getMeetingDashboard ────────────────────────────────────────

export async function getMeetingDashboard(filters: {
  startDate?: string;
  endDate?:   string;
  unitId?:    string;
}): Promise<MeetingDashboardData> {
  await requireModule("meetings");
  const perms = await getMyPermissions();
  const canAccess =
    perms.includes("*") ||
    perms.includes("meeting:manage") ||
    perms.includes("meeting:evaluate");
  if (!canAccess) throw new AuthError("FORBIDDEN", "Хандах эрхгүй.");

  const orgId = await getSessionOrgId();
  const today = ubToday();

  // Org units for filter dropdown (flat list)
  const units = await db
    .select({ id: orgUnits.id, name: orgUnits.name })
    .from(orgUnits)
    .where(and(eq(orgUnits.organizationId, orgId), eq(orgUnits.isActive, true)))
    .orderBy(orgUnits.name);

  // Validate unitId belongs to this org (defense-in-depth on top of RLS)
  if (filters.unitId && !units.some((u) => u.id === filters.unitId)) {
    return emptyDashboard(units);
  }

  // Unit → user filter via primary assignment
  let unitUserIds: string[] | null = null;
  if (filters.unitId) {
    const rows = await db
      .selectDistinct({ userId: userOrgUnits.userId })
      .from(userOrgUnits)
      .innerJoin(users, eq(userOrgUnits.userId, users.id))
      .where(
        and(
          eq(userOrgUnits.orgUnitId, filters.unitId),
          eq(userOrgUnits.isPrimary, true),
          eq(users.organizationId, orgId),
        ),
      );
    unitUserIds = rows.map((r) => r.userId);
    if (unitUserIds.length === 0) return emptyDashboard(units);
  }

  // Meeting date range conditions
  const meetingConds = [eq(meetings.organizationId, orgId), liveMeeting];
  if (filters.startDate) meetingConds.push(gte(meetings.meetingDate, filters.startDate));
  if (filters.endDate)   meetingConds.push(lte(meetings.meetingDate, filters.endDate));

  // Target join condition (with optional unit user filter)
  const baseTargetCond = eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id);
  const targetJoinCond = unitUserIds
    ? and(baseTargetCond, inArray(meetingAssignmentTargets.assigneeUserId, unitUserIds))!
    : baseTargetCond;

  // Main join: all targets for filtered meetings
  const rows = await db
    .select({
      meetingId:    meetings.id,
      meetingDate:  meetings.meetingDate,
      assignmentId: meetingAssignments.id,
      dueDate:      meetingAssignments.dueDate,
      targetId:     meetingAssignmentTargets.id,
      assigneeId:   meetingAssignmentTargets.assigneeUserId,
      status:       meetingAssignmentTargets.status,
      score:        meetingAssignmentTargets.score,
    })
    .from(meetings)
    .innerJoin(meetingAssignments, and(eq(meetingAssignments.meetingId, meetings.id), liveAssignment))
    .innerJoin(meetingAssignmentTargets, targetJoinCond)
    .where(and(...meetingConds));

  if (rows.length === 0) return emptyDashboard(units);

  // Deduplicate by targetId
  const seenTargets = new Map<string, typeof rows[0]>();
  for (const r of rows) seenTargets.set(r.targetId, r);
  const targets = [...seenTargets.values()];

  const uniqueMeetings    = new Set(targets.map((t) => t.meetingId));
  const uniqueAssignments = new Set(targets.map((t) => t.assignmentId));

  // ── Summary (Q-04: evaluated only; unevaluated counted separately) ──
  const { avg: avgScore, evaluatedCount, unevaluatedCount } = summarizeScores(targets);
  const overdueCount   = targets.filter(
    (t) => isTargetOverdue(t.dueDate, t.status, today),
  ).length;

  // ── Status breakdown ─────────────────────────────────────────
  const statusCounts: Record<string, number> = {};
  for (const t of targets) statusCounts[t.status] = (statusCounts[t.status] ?? 0) + 1;
  const statusBreakdown = [
    { status: "assigned",  label: "Хуваарилагдсан", count: statusCounts["assigned"]  ?? 0 },
    { status: "submitted", label: "Илгээсэн",        count: statusCounts["submitted"] ?? 0 },
    { status: "evaluated", label: "Үнэлэгдсэн",      count: statusCounts["evaluated"] ?? 0 },
  ];

  // ── Monthly trend (same formula as summary) ───────────────────
  type MonthEntry = { meetingIds: Set<string>; targets: typeof targets };
  const monthMap = new Map<string, MonthEntry>();
  for (const t of targets) {
    const month = (t.meetingDate as string).substring(0, 7);
    if (!monthMap.has(month)) monthMap.set(month, { meetingIds: new Set(), targets: [] });
    const e = monthMap.get(month)!;
    e.meetingIds.add(t.meetingId);
    e.targets.push(t);
  }
  const monthlyTrend = [...monthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, e]) => ({
      month,
      meetingCount: e.meetingIds.size,
      avgScore:     summarizeScores(e.targets).avg,
    }));

  // ── Score distribution (buckets of targets with score) ────────
  const scoreDist = [
    // EVAL-003 / Q-03: buckets follow the A–F scale (src/lib/utils/grade.ts)
    { range: "F 0–59",   min: 0,  max: 59  },
    { range: "D 60–69",  min: 60, max: 69  },
    { range: "C 70–79",  min: 70, max: 79  },
    { range: "B 80–89",  min: 80, max: 89  },
    { range: "A 90–100", min: 90, max: 100 },
  ];
  const scoreDistribution = scoreDist.map((b) => ({
    range: b.range,
    count: targets.filter(
      (t) => t.status === "evaluated" && t.score !== null && t.score >= b.min && t.score <= b.max,
    ).length,
  }));

  // ── Top performers (same formula; min evaluated count so one 100-score target does not lead) ──
  const perfMap = new Map<string, typeof targets>();
  for (const t of targets) {
    if (!perfMap.has(t.assigneeId)) perfMap.set(t.assigneeId, []);
    perfMap.get(t.assigneeId)!.push(t);
  }
  const perfSummary = new Map(
    [...perfMap.entries()]
      .map(([userId, ts]) => [userId, { targetCount: ts.length, ...summarizeScores(ts) }] as const)
      .filter(([, s]) => s.evaluatedCount >= TOP_PERFORMER_MIN_EVALUATED),
  );

  const perfIds   = [...perfSummary.keys()];
  const perfUsers = perfIds.length === 0 ? [] : await db
    .select({ id: users.id, lastName: users.lastName, firstName: users.firstName })
    .from(users)
    .where(and(inArray(users.id, perfIds), eq(users.organizationId, orgId)));

  const topPerformers = perfUsers
    .map((u) => {
      const p = perfSummary.get(u.id)!;
      return {
        userId:         u.id,
        name:           `${u.lastName.charAt(0)}. ${u.firstName}`,
        targetCount:    p.targetCount,
        evaluatedCount: p.evaluatedCount,
        avgScore:       p.avg,
      };
    })
    .sort((a, b) => (b.avgScore ?? 0) - (a.avgScore ?? 0) || b.evaluatedCount - a.evaluatedCount)
    .slice(0, 10);

  return {
    summary: {
      totalMeetings:    uniqueMeetings.size,
      totalAssignments: uniqueAssignments.size,
      totalTargets:     targets.length,
      avgScore,
      evaluatedCount,
      unevaluatedCount,
      overdueCount,
    },
    statusBreakdown,
    monthlyTrend,
    scoreDistribution,
    topPerformers,
    topPerformersMinEvaluated: TOP_PERFORMER_MIN_EVALUATED,
    units,
  };
}
