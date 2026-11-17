"use server";

import { revalidatePath } from "next/cache";
import { eq, and, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import { userOrgUnits, orgUnits, positions, users } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { addAssignmentSchema } from "@/lib/validators/assignments";
import { allInOrg } from "@/server/queries/same-org";
import { writeAuditLog } from "@/lib/audit";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

/** Returns true if the given userId belongs to the session org (or caller is super-admin). */
async function assertUserInOrg(
  userId: string,
  superAdmin: boolean,
  sessionOrgId: string
): Promise<boolean> {
  if (superAdmin) return true;
  const [u] = await db
    .select({ orgId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u?.orgId === sessionOrgId;
}

/** The target user's org + display name (audit log context). */
async function targetUser(userId: string) {
  const [u] = await db
    .select({ orgId: users.organizationId, lastName: users.lastName, firstName: users.firstName })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  return u ?? null;
}


export async function getUserAssignments(userId: string) {
  const session = await requirePermission("users:update");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = await getSessionOrgId();

  if (!(await assertUserInOrg(userId, superAdmin, orgId))) {
    return [];
  }

  return db
    .select({
      id:           userOrgUnits.id,
      userId:       userOrgUnits.userId,
      orgUnitId:    userOrgUnits.orgUnitId,
      orgUnitName:  sql<string>`COALESCE(${orgUnits.name}, '')`,
      positionId:   userOrgUnits.positionId,
      positionName: positions.name,
      isPrimary:    userOrgUnits.isPrimary,
      isManager:    userOrgUnits.isManager,
    })
    .from(userOrgUnits)
    .innerJoin(users, eq(users.id, userOrgUnits.userId))
    .leftJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
    .where(and(
      eq(userOrgUnits.userId, userId),
      superAdmin ? undefined : eq(users.organizationId, orgId),
    ))
    .orderBy(userOrgUnits.isPrimary);
}

export async function addAssignment(
  userId: string,
  data: unknown
): Promise<ActionResult> {
  const session = await requirePermission("users:update");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = await getSessionOrgId();

  if (!(await assertUserInOrg(userId, superAdmin, orgId))) {
    return { ok: false, error: "Хэрэглэгч энэ байгууллагад харьяалагддаггүй." };
  }

  const parsed = addAssignmentSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { orgUnitId, positionId, isPrimary, isManager } = parsed.data;

  // ORG-003: unit and position must belong to the employee's org (also for a super-admin)
  const [target] = await db
    .select({ orgId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  if (!target || !(await allInOrg(orgUnits, orgUnitId, target.orgId))) {
    return { ok: false, error: "Нэгж энэ байгууллагад харьяалагддаггүй." };
  }
  if (!(await allInOrg(positions, positionId, target.orgId))) {
    return { ok: false, error: "Албан тушаал энэ байгууллагад харьяалагддаггүй." };
  }

  // ORG-004: duplicate check, primary switch and insert in one transaction
  const added = await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: userOrgUnits.id })
      .from(userOrgUnits)
      .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.orgUnitId, orgUnitId)))
      .limit(1);
    if (existing) return false;

    if (isPrimary) {
      await tx
        .update(userOrgUnits)
        .set({ isPrimary: false })
        .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)));
    }

    await tx.insert(userOrgUnits).values({
      userId,
      orgUnitId,
      positionId: positionId || null,
      isPrimary,
      isManager,
    });
    return true;
  });
  if (!added) return { ok: false, error: "Хэрэглэгч энэ нэгжид аль хэдийн бүртгэлтэй байна." };

  void writeAuditLog({
    organizationId: target.orgId,
    actorUserId:    session.user.id,
    actorName:      session.user.name ?? null,
    action:         "assignment.added",
    targetType:     "user",
    targetId:       userId,
    summary:        "Нэгжийн оноолт нэмэгдлээ",
    metadata:       { orgUnitId, positionId: positionId || null, isPrimary, isManager },
  });
  revalidatePath(`/users/${userId}/edit`);
  return { ok: true, data: undefined };
}

export async function removeAssignment(
  assignmentId: string,
  userId: string
): Promise<ActionResult> {
  const session = await requirePermission("users:update");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = await getSessionOrgId();

  if (!(await assertUserInOrg(userId, superAdmin, orgId))) {
    return { ok: false, error: "Хэрэглэгч энэ байгууллагад харьяалагддаггүй." };
  }

  const [removed] = await db.delete(userOrgUnits).where(
    and(eq(userOrgUnits.id, assignmentId), eq(userOrgUnits.userId, userId))
  ).returning({ orgUnitId: userOrgUnits.orgUnitId, isPrimary: userOrgUnits.isPrimary, isManager: userOrgUnits.isManager });
  if (!removed) return { ok: false, error: "Оноолт олдсонгүй." };

  const u = await targetUser(userId);
  if (u?.orgId) {
    void writeAuditLog({
      organizationId: u.orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "assignment.removed",
      targetType:     "user",
      targetId:       userId,
      targetLabel:    `${u.lastName} ${u.firstName}`,
      summary:        "Нэгжийн оноолт хасагдлаа",
      metadata:       removed,
    });
  }
  revalidatePath(`/users/${userId}/edit`);
  return { ok: true, data: undefined };
}

export async function setPrimaryAssignment(
  assignmentId: string,
  userId: string
): Promise<ActionResult> {
  const session = await requirePermission("users:update");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = await getSessionOrgId();

  if (!(await assertUserInOrg(userId, superAdmin, orgId))) {
    return { ok: false, error: "Хэрэглэгч энэ байгууллагад харьяалагддаггүй." };
  }

  // ORG-004: the chosen assignment must be this user's — checked before anything is cleared,
  // and clear + set run in one transaction (a bad id never leaves the user without a primary unit)
  const switched = await db.transaction(async (tx) => {
    const [chosen] = await tx
      .select({ id: userOrgUnits.id, orgUnitId: userOrgUnits.orgUnitId })
      .from(userOrgUnits)
      .where(and(eq(userOrgUnits.id, assignmentId), eq(userOrgUnits.userId, userId)))
      .for("update");
    if (!chosen) return null;
    await tx
      .update(userOrgUnits)
      .set({ isPrimary: false })
      .where(and(eq(userOrgUnits.userId, userId), ne(userOrgUnits.id, assignmentId)));
    await tx
      .update(userOrgUnits)
      .set({ isPrimary: true })
      .where(eq(userOrgUnits.id, assignmentId));
    return chosen;
  });
  if (!switched) return { ok: false, error: "Оноолт олдсонгүй." };

  const u = await targetUser(userId);
  if (u?.orgId) {
    void writeAuditLog({
      organizationId: u.orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "assignment.primary_changed",
      targetType:     "user",
      targetId:       userId,
      targetLabel:    `${u.lastName} ${u.firstName}`,
      summary:        "Үндсэн нэгж солигдлоо",
      metadata:       { orgUnitId: switched.orgUnitId },
    });
  }
  revalidatePath(`/users/${userId}/edit`);
  return { ok: true, data: undefined };
}
