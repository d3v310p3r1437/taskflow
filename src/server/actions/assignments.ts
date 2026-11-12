"use server";

import { revalidatePath } from "next/cache";
import { eq, and, sql } from "drizzle-orm";
import { db } from "@/db";
import { userOrgUnits, orgUnits, positions, users } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { addAssignmentSchema } from "@/lib/validators/assignments";
import { allInOrg } from "@/server/queries/same-org";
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

  // Ensure not already assigned to this unit
  const [existing] = await db
    .select({ id: userOrgUnits.id })
    .from(userOrgUnits)
    .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.orgUnitId, orgUnitId)))
    .limit(1);
  if (existing) {
    return { ok: false, error: "Хэрэглэгч энэ нэгжид аль хэдийн бүртгэлтэй байна." };
  }

  // If marking as primary, clear existing primary
  if (isPrimary) {
    await db
      .update(userOrgUnits)
      .set({ isPrimary: false })
      .where(and(eq(userOrgUnits.userId, userId), eq(userOrgUnits.isPrimary, true)));
  }

  await db.insert(userOrgUnits).values({
    userId,
    orgUnitId,
    positionId: positionId || null,
    isPrimary,
    isManager,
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

  await db.delete(userOrgUnits).where(
    and(eq(userOrgUnits.id, assignmentId), eq(userOrgUnits.userId, userId))
  );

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

  // Clear all primary flags for this user
  await db
    .update(userOrgUnits)
    .set({ isPrimary: false })
    .where(eq(userOrgUnits.userId, userId));

  // Set the chosen one as primary
  await db
    .update(userOrgUnits)
    .set({ isPrimary: true })
    .where(and(eq(userOrgUnits.id, assignmentId), eq(userOrgUnits.userId, userId)));

  revalidatePath(`/users/${userId}/edit`);
  return { ok: true, data: undefined };
}
