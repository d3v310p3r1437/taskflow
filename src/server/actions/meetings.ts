"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/db";
import {
  meetings,
  meetingAssignments,
  meetingAssignmentTargets,
} from "@/db/schema/meetings";
import { users, userOrgUnits } from "@/db/schema/users";
import { orgUnits, positions } from "@/db/schema/organizations";
import {
  requirePermission,
  getSessionOrgId,
  requireSession,
  getMyPermissions,
} from "@/lib/rbac";
import { notify } from "@/lib/notify";
import { zodFieldErrors, type ActionResult } from "./types";
import {
  createMeetingSchema,
  updateMeetingSchema,
  addAssignmentSchema,
  updateAssignmentSchema,
} from "@/lib/validators/meetings";
import { eq, and, inArray, desc, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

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
  approvedAt: Date | null;
  score: number | null;
  evalNote: string | null;
  evaluatedAt: Date | null;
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

async function canManageMeetings(perms: string[]): Promise<boolean> {
  return perms.includes("*") || perms.includes("meeting:manage");
}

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
    .where(and(eq(meetings.id, id), eq(meetings.organizationId, orgId)))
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
    .where(eq(meetings.id, id));

  // Notify all targets of this meeting's assignments
  const targetRows = await db
    .selectDistinct({ userId: meetingAssignmentTargets.assigneeUserId })
    .from(meetingAssignmentTargets)
    .innerJoin(
      meetingAssignments,
      eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
    )
    .where(eq(meetingAssignments.meetingId, id));

  for (const { userId } of targetRows) {
    void notify({
      organizationId: orgId,
      userId,
      actorId: session.user.id,
      type:    "meeting_updated",
      title:   "Хурлын мэдээлэл шинэчлэгдлээ",
      body:    (actor) => `${actor} хурлын мэдээллийг шинэчлэв.`,
      link:    `/meetings/${id}`,
    });
  }

  revalidatePath(`/meetings/${id}`);
  revalidatePath("/meetings");
  return { ok: true, data: undefined };
}

// ── addAssignment ──────────────────────────────────────────────

export async function addAssignment(
  raw: unknown,
): Promise<ActionResult<void>> {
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
    .where(and(eq(meetings.id, d.meetingId), eq(meetings.organizationId, orgId)))
    .limit(1);
  if (!meeting) return { ok: false, error: "Хурал олдсонгүй." };

  // Resolve recipients → deduplicated user targets
  type TargetEntry = {
    assigneeUserId: string;
    sourceType: string;
    sourcePositionId: string | null;
  };
  const targetMap = new Map<string, TargetEntry>();

  for (const r of d.recipients) {
    if (r.type === "position") {
      // Snapshot: find all users in this position within the org
      const positionUsers = await db
        .selectDistinct({ userId: userOrgUnits.userId })
        .from(userOrgUnits)
        .innerJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
        .innerJoin(users, eq(userOrgUnits.userId, users.id))
        .where(
          and(
            eq(userOrgUnits.positionId, r.id),
            eq(orgUnits.organizationId, orgId),
            eq(users.isActive, true),
          ),
        );
      for (const { userId } of positionUsers) {
        if (!targetMap.has(userId)) {
          targetMap.set(userId, {
            assigneeUserId:   userId,
            sourceType:       "position",
            sourcePositionId: r.id,
          });
        }
      }
    } else {
      // Direct user — verify they belong to org and are active
      const [userCheck] = await db
        .select({ id: users.id })
        .from(users)
        .where(
          and(
            eq(users.id, r.id),
            eq(users.organizationId, orgId),
            eq(users.isActive, true),
          ),
        )
        .limit(1);
      if (userCheck && !targetMap.has(r.id)) {
        targetMap.set(r.id, {
          assigneeUserId:   r.id,
          sourceType:       "user",
          sourcePositionId: null,
        });
      }
    }
  }

  const targetValues = [...targetMap.values()];
  if (targetValues.length === 0) {
    return { ok: false, error: "Хариуцагч олдсонгүй эсвэл тохирох эрх байхгүй." };
  }

  // Transaction: assignment + targets
  const assignment = await db.transaction(async (tx) => {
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
  return { ok: true, data: undefined };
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
    .where(
      and(eq(meetingAssignments.id, id), eq(meetingAssignments.organizationId, orgId)),
    )
    .limit(1);
  if (!existing) return { ok: false, error: "Үүрэг олдсонгүй." };

  await db
    .update(meetingAssignments)
    .set({ content: d.content, dueDate: d.dueDate || null, updatedAt: new Date() })
    .where(eq(meetingAssignments.id, id));

  // Notify all targets of this assignment
  const targetRows = await db
    .select({ userId: meetingAssignmentTargets.assigneeUserId })
    .from(meetingAssignmentTargets)
    .where(eq(meetingAssignmentTargets.assignmentId, id));

  for (const { userId } of targetRows) {
    void notify({
      organizationId: orgId,
      userId,
      actorId: session.user.id,
      type:    "meeting_assignment_updated",
      title:   "Хурлын үүрэг шинэчлэгдлээ",
      body:    (actor) => `${actor} хурлын үүргийг шинэчлэв.`,
      link:    `/meetings/${existing.meetingId}`,
    });
  }

  revalidatePath(`/meetings/${existing.meetingId}`);
  return { ok: true, data: undefined };
}

// ── getMeetings ────────────────────────────────────────────────

export async function getMeetings(): Promise<ActionResult<MeetingListItem[]>> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const perms = await getMyPermissions();
  const canManage = await canManageMeetings(perms);

  if (canManage) {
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
      })
      .from(meetings)
      .leftJoin(meetingAssignments, eq(meetingAssignments.meetingId, meetings.id))
      .leftJoin(
        meetingAssignmentTargets,
        eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
      )
      .where(eq(meetings.organizationId, orgId))
      .groupBy(meetings.id)
      .orderBy(desc(meetings.meetingDate));

    return {
      ok: true,
      data: rows.map((r) => ({
        ...r,
        assignmentCount: Number(r.assignmentCount),
        targetCount:     Number(r.targetCount),
      })),
    };
  }

  // Non-manager: only meetings where user is a target
  const myMeetingIdRows = await db
    .selectDistinct({ meetingId: meetingAssignments.meetingId })
    .from(meetingAssignmentTargets)
    .innerJoin(
      meetingAssignments,
      eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
    )
    .where(eq(meetingAssignmentTargets.assigneeUserId, session.user.id));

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
    })
    .from(meetings)
    .leftJoin(meetingAssignments, eq(meetingAssignments.meetingId, meetings.id))
    .leftJoin(
      meetingAssignmentTargets,
      eq(meetingAssignmentTargets.assignmentId, meetingAssignments.id),
    )
    .where(and(eq(meetings.organizationId, orgId), inArray(meetings.id, myIds)))
    .groupBy(meetings.id)
    .orderBy(desc(meetings.meetingDate));

  return {
    ok: true,
    data: rows.map((r) => ({
      ...r,
      assignmentCount: Number(r.assignmentCount),
      targetCount:     Number(r.targetCount),
    })),
  };
}

// ── getMeetingById ─────────────────────────────────────────────

export async function getMeetingById(
  id: string,
): Promise<ActionResult<MeetingDetail>> {
  const session = await requireSession();
  const orgId = await getSessionOrgId();
  const perms = await getMyPermissions();
  const canManage = await canManageMeetings(perms);

  const [meeting] = await db
    .select()
    .from(meetings)
    .where(and(eq(meetings.id, id), eq(meetings.organizationId, orgId)))
    .limit(1);

  if (!meeting) return { ok: false, error: "Хурал олдсонгүй." };

  // Access check for non-managers
  if (!canManage) {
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
          eq(meetingAssignmentTargets.assigneeUserId, session.user.id),
        ),
      )
      .limit(1);
    if (!target) return { ok: false, error: "FORBIDDEN" };
  }

  const assignmentRows = await db
    .select()
    .from(meetingAssignments)
    .where(eq(meetingAssignments.meetingId, id))
    .orderBy(meetingAssignments.createdAt);

  if (assignmentRows.length === 0) {
    return { ok: true, data: { ...meeting, assignments: [] } };
  }

  const assignmentIds = assignmentRows.map((a) => a.id);
  const assigneeUser = alias(users, "assignee_user");

  const targetRows = await db
    .select({
      id:               meetingAssignmentTargets.id,
      assignmentId:     meetingAssignmentTargets.assignmentId,
      assigneeUserId:   meetingAssignmentTargets.assigneeUserId,
      assigneeLastName: assigneeUser.lastName,
      assigneeFirstName: assigneeUser.firstName,
      sourceType:       meetingAssignmentTargets.sourceType,
      sourcePositionId: meetingAssignmentTargets.sourcePositionId,
      status:           meetingAssignmentTargets.status,
      fulfillmentText:  meetingAssignmentTargets.fulfillmentText,
      submittedAt:      meetingAssignmentTargets.submittedAt,
      approvedAt:       meetingAssignmentTargets.approvedAt,
      score:            meetingAssignmentTargets.score,
      evalNote:         meetingAssignmentTargets.evalNote,
      evaluatedAt:      meetingAssignmentTargets.evaluatedAt,
    })
    .from(meetingAssignmentTargets)
    .innerJoin(assigneeUser, eq(meetingAssignmentTargets.assigneeUserId, assigneeUser.id))
    .where(inArray(meetingAssignmentTargets.assignmentId, assignmentIds))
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

// ── getOrgPositions (for assignment form) ──────────────────────

export async function getOrgPositions(): Promise<OrgPositionOption[]> {
  await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  return db
    .select({ id: positions.id, name: positions.name })
    .from(positions)
    .where(eq(positions.organizationId, orgId))
    .orderBy(positions.name);
}

// ── getOrgActiveUsers (for assignment form) ────────────────────

export async function getOrgActiveUsers(): Promise<OrgUserOption[]> {
  await requirePermission("meeting:manage");
  const orgId = await getSessionOrgId();

  return db
    .select({
      id:        users.id,
      lastName:  users.lastName,
      firstName: users.firstName,
    })
    .from(users)
    .where(and(eq(users.organizationId, orgId), eq(users.isActive, true)))
    .orderBy(users.lastName, users.firstName);
}
