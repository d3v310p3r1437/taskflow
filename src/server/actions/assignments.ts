"use server";

import { revalidatePath } from "next/cache";
import { eq, and, sql } from "drizzle-orm";
import { db } from "@/db";
import { userOrgUnits, orgUnits, positions } from "@/db/schema";
import { requirePermission } from "@/lib/rbac";
import { addAssignmentSchema } from "@/lib/validators/assignments";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

export async function getUserAssignments(userId: string) {
  await requirePermission("users:update");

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
    .leftJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
    .where(eq(userOrgUnits.userId, userId))
    .orderBy(userOrgUnits.isPrimary);
}

export async function addAssignment(
  userId: string,
  data: unknown
): Promise<ActionResult> {
  const session = await requirePermission("users:update");
  const parsed = addAssignmentSchema.safeParse(data);
  if (!parsed.success) {
    return { ok: false, error: "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
  }

  const { orgUnitId, positionId, isPrimary, isManager } = parsed.data;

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
  await requirePermission("users:update");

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
  await requirePermission("users:update");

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
