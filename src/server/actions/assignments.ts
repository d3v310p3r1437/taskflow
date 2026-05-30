"use server";

import { revalidatePath } from "next/cache";
import { eq, and, desc } from "drizzle-orm";
import { db } from "@/db";
import { userOrgUnits, orgUnits, positions, users } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import {
  addAssignmentSchema,
  updateAssignmentSchema,
  type AddAssignmentInput,
  type UpdateAssignmentInput,
} from "@/lib/validators/assignments";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

function revalidate(userId: string) {
  revalidatePath(`/users/${userId}/edit`);
  revalidatePath("/users");
}

// ── Read ────────────────────────────────────────────────────

export async function getUserAssignments(userId: string) {
  await requirePermission("users:update");

  return db
    .select({
      id:           userOrgUnits.id,
      userId:       userOrgUnits.userId,
      orgUnitId:    userOrgUnits.orgUnitId,
      orgUnitName:  orgUnits.name,
      positionId:   userOrgUnits.positionId,
      positionName: positions.name,
      isPrimary:    userOrgUnits.isPrimary,
      isManager:    userOrgUnits.isManager,
    })
    .from(userOrgUnits)
    .innerJoin(orgUnits, eq(userOrgUnits.orgUnitId, orgUnits.id))
    .leftJoin(positions, eq(userOrgUnits.positionId, positions.id))
    .where(eq(userOrgUnits.userId, userId))
    .orderBy(desc(userOrgUnits.isPrimary), userOrgUnits.createdAt);
}

// ── Org scoping guard (shared) ───────────────────────────────

async function guardUserOrg(
  userId: string,
  superAdmin: boolean
): Promise<{ ok: false; error: string } | { ok: true; organizationId: string }> {
  const [row] = await db
    .select({ organizationId: users.organizationId })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);

  if (!row) return { ok: false, error: "Хэрэглэгч олдсонгүй." };

  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (row.organizationId !== orgId) {
      return { ok: false, error: "Энэ хэрэглэгчийг засах эрх байхгүй." };
    }
  }
  return { ok: true, organizationId: row.organizationId };
}

// ── Add ─────────────────────────────────────────────────────

export async function addAssignment(
  userId: string,
  input: AddAssignmentInput
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const guard = await guardUserOrg(userId, superAdmin);
    if (!guard.ok) return guard;

    const parsed = addAssignmentSchema.safeParse(input);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    // Verify org unit belongs to the same org
    const [unit] = await db
      .select({ organizationId: orgUnits.organizationId })
      .from(orgUnits)
      .where(eq(orgUnits.id, parsed.data.orgUnitId))
      .limit(1);

    if (!unit || unit.organizationId !== guard.organizationId) {
      return { ok: false, error: "Сонгосон нэгж энэ байгууллагад харьяалагддаггүй." };
    }

    // Prevent duplicate user+unit assignment
    const [duplicate] = await db
      .select({ id: userOrgUnits.id })
      .from(userOrgUnits)
      .where(
        and(
          eq(userOrgUnits.userId, userId),
          eq(userOrgUnits.orgUnitId, parsed.data.orgUnitId)
        )
      )
      .limit(1);

    if (duplicate) {
      return { ok: false, error: "Хэрэглэгч энэ нэгжид аль хэдийн бүртгэлтэй байна." };
    }

    const [created] = await db.transaction(async (tx) => {
      if (parsed.data.isPrimary) {
        await tx
          .update(userOrgUnits)
          .set({ isPrimary: false })
          .where(
            and(
              eq(userOrgUnits.userId, userId),
              eq(userOrgUnits.isPrimary, true)
            )
          );
      }
      return tx
        .insert(userOrgUnits)
        .values({
          userId,
          orgUnitId:  parsed.data.orgUnitId,
          positionId: parsed.data.positionId ?? null,
          isPrimary:  parsed.data.isPrimary,
          isManager:  parsed.data.isManager,
        })
        .returning({ id: userOrgUnits.id });
    });

    revalidate(userId);
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Remove ───────────────────────────────────────────────────

export async function removeAssignment(
  id: string,
  userId: string
): Promise<ActionResult> {
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const guard = await guardUserOrg(userId, superAdmin);
    if (!guard.ok) return guard;

    const [row] = await db
      .select({ userId: userOrgUnits.userId })
      .from(userOrgUnits)
      .where(eq(userOrgUnits.id, id))
      .limit(1);

    if (!row || row.userId !== userId) {
      return { ok: false, error: "Томилгоо олдсонгүй." };
    }

    await db.delete(userOrgUnits).where(eq(userOrgUnits.id, id));
    revalidate(userId);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Set primary ──────────────────────────────────────────────

export async function setPrimaryAssignment(
  id: string,
  userId: string
): Promise<ActionResult> {
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const guard = await guardUserOrg(userId, superAdmin);
    if (!guard.ok) return guard;

    const [row] = await db
      .select({ userId: userOrgUnits.userId })
      .from(userOrgUnits)
      .where(eq(userOrgUnits.id, id))
      .limit(1);

    if (!row || row.userId !== userId) {
      return { ok: false, error: "Томилгоо олдсонгүй." };
    }

    await db.transaction(async (tx) => {
      await tx
        .update(userOrgUnits)
        .set({ isPrimary: false })
        .where(
          and(
            eq(userOrgUnits.userId, userId),
            eq(userOrgUnits.isPrimary, true)
          )
        );
      await tx
        .update(userOrgUnits)
        .set({ isPrimary: true })
        .where(eq(userOrgUnits.id, id));
    });

    revalidate(userId);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Update flags ─────────────────────────────────────────────

export async function updateAssignment(
  id: string,
  userId: string,
  input: UpdateAssignmentInput
): Promise<ActionResult> {
  try {
    const session = await requirePermission("users:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const guard = await guardUserOrg(userId, superAdmin);
    if (!guard.ok) return guard;

    const [row] = await db
      .select({ userId: userOrgUnits.userId })
      .from(userOrgUnits)
      .where(eq(userOrgUnits.id, id))
      .limit(1);

    if (!row || row.userId !== userId) {
      return { ok: false, error: "Томилгоо олдсонгүй." };
    }

    const parsed = updateAssignmentSchema.safeParse(input);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл." };
    }

    await db.transaction(async (tx) => {
      if (parsed.data.isPrimary) {
        await tx
          .update(userOrgUnits)
          .set({ isPrimary: false })
          .where(
            and(
              eq(userOrgUnits.userId, userId),
              eq(userOrgUnits.isPrimary, true)
            )
          );
      }
      await tx
        .update(userOrgUnits)
        .set({
          isPrimary: parsed.data.isPrimary,
          isManager: parsed.data.isManager,
        })
        .where(eq(userOrgUnits.id, id));
    });

    revalidate(userId);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
