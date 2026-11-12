"use server";

import { revalidatePath } from "next/cache";
import { eq, and, count, isNull, sql, ne } from "drizzle-orm";
import { db } from "@/db";
import { positions, orgUnits, userOrgUnits } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { positionFormSchema } from "@/lib/validators/positions";
import { allInOrg } from "@/server/queries/same-org";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";

// ── Internal helpers ────────────────────────────────────────

type TX = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Compact a group's sort_order to 0,1,2,... (excluding excludeId).
 * Call before moving a position out of its current group.
 */
async function normalizeGroup(
  tx: TX,
  orgId: string,
  orgUnitId: string | null,
  excludeId?: string,
) {
  const siblings = await tx
    .select({ id: positions.id })
    .from(positions)
    .where(
      and(
        eq(positions.organizationId, orgId),
        orgUnitId ? eq(positions.orgUnitId, orgUnitId) : isNull(positions.orgUnitId),
        excludeId ? ne(positions.id, excludeId) : undefined,
      )
    )
    .orderBy(positions.sortOrder, positions.name);
  for (let i = 0; i < siblings.length; i++) {
    await tx
      .update(positions)
      .set({ sortOrder: i, updatedAt: new Date() })
      .where(eq(positions.id, siblings[i].id));
  }
}

/**
 * Insert a slot into a group at the specified position.
 * Shifts existing siblings to make room and returns the sortOrder for the new item.
 * insertAfter: "first" | "last" | <sibling uuid>
 */
async function placeInGroup(
  tx: TX,
  orgId: string,
  orgUnitId: string | null,
  insertAfter: string,
  excludeId?: string,
): Promise<number> {
  const siblings = await tx
    .select({ id: positions.id })
    .from(positions)
    .where(
      and(
        eq(positions.organizationId, orgId),
        orgUnitId ? eq(positions.orgUnitId, orgUnitId) : isNull(positions.orgUnitId),
        excludeId ? ne(positions.id, excludeId) : undefined,
      )
    )
    .orderBy(positions.sortOrder, positions.name);

  let targetIdx: number;
  if (insertAfter === "first") {
    targetIdx = 0;
  } else if (!insertAfter || insertAfter === "last") {
    targetIdx = siblings.length;
  } else {
    const afterIdx = siblings.findIndex((s) => s.id === insertAfter);
    targetIdx = afterIdx >= 0 ? afterIdx + 1 : siblings.length;
  }

  // Shift siblings: those before target keep index, those after get index+1
  for (let i = 0; i < siblings.length; i++) {
    const newOrder = i < targetIdx ? i : i + 1;
    await tx
      .update(positions)
      .set({ sortOrder: newOrder, updatedAt: new Date() })
      .where(eq(positions.id, siblings[i].id));
  }

  return targetIdx;
}

// ── Read ────────────────────────────────────────────────────

export async function getPositions() {
  const session = await requirePermission("positions:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin ? null : await getSessionOrgId();

  const rows = await db
    .select({
      id: positions.id,
      organizationId: positions.organizationId,
      orgUnitId: positions.orgUnitId,
      name: positions.name,
      description: positions.description,
      sortOrder: positions.sortOrder,
      createdAt: positions.createdAt,
      updatedAt: positions.updatedAt,
      unitName: orgUnits.name,
    })
    .from(positions)
    .leftJoin(orgUnits, eq(positions.orgUnitId, orgUnits.id))
    .where(orgId ? eq(positions.organizationId, orgId) : undefined)
    .orderBy(sql`${orgUnits.name} NULLS FIRST`, positions.sortOrder, positions.name);

  return rows;
}

export async function getPositionById(id: string) {
  const session = await requirePermission("positions:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  const [row] = await db
    .select()
    .from(positions)
    .where(eq(positions.id, id))
    .limit(1);

  if (!row) return null;
  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (row.organizationId !== orgId) return null;
  }
  return row;
}

// ── Create ──────────────────────────────────────────────────

export async function createPosition(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    await requirePermission("positions:create");
    const orgId = await getSessionOrgId();

    const raw = {
      name:         formData.get("name") as string,
      description:  (formData.get("description") as string) || undefined,
      orgUnitId:    (formData.get("orgUnitId") as string) || undefined,
      positionType: (formData.get("positionType") as string) || undefined,
    };

    const parsed = positionFormSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const orgUnitIdVal = parsed.data.orgUnitId || null;
    const insertAfterVal = (formData.get("insertAfter") as string) || "last";
    if (!(await allInOrg(orgUnits, orgUnitIdVal, orgId))) {
      return { ok: false, error: "Нэгж энэ байгууллагад харьяалагддаггүй." }; // ORG-003
    }

    const [created] = await db.transaction(async (tx) => {
      const sortOrder = await placeInGroup(tx, orgId, orgUnitIdVal, insertAfterVal);
      return tx
        .insert(positions)
        .values({
          organizationId: orgId,
          name:         parsed.data.name,
          description:  parsed.data.description || null,
          orgUnitId:    orgUnitIdVal,
          positionType: parsed.data.positionType || null,
          sortOrder,
        })
        .returning({ id: positions.id });
    });

    revalidatePath("/positions");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    logActionError("positions#createPosition", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Update ──────────────────────────────────────────────────

export async function updatePosition(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("positions:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [current] = await db
      .select({ organizationId: positions.organizationId, orgUnitId: positions.orgUnitId })
      .from(positions)
      .where(eq(positions.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Албан тушаал олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ албан тушаалыг засах эрх байхгүй." };
      }
    }

    const raw = {
      name:         formData.get("name") as string,
      description:  (formData.get("description") as string) || undefined,
      orgUnitId:    (formData.get("orgUnitId") as string) || undefined,
      positionType: (formData.get("positionType") as string) || undefined,
    };

    const parsed = positionFormSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const insertAfterVal = (formData.get("insertAfter") as string) || "";
    const oldOrgUnitId = current.orgUnitId;
    const newOrgUnitId = parsed.data.orgUnitId || null;
    if (!(await allInOrg(orgUnits, newOrgUnitId, current.organizationId))) {
      return { ok: false, error: "Нэгж энэ байгууллагад харьяалагддаггүй." }; // ORG-003
    }

    await db.transaction(async (tx) => {
      let newSortOrder: number | undefined;

      if (oldOrgUnitId !== newOrgUnitId) {
        // Compact the old group regardless of whether insertAfter is set
        await normalizeGroup(tx, current.organizationId, oldOrgUnitId, id);
      }
      if (insertAfterVal) {
        newSortOrder = await placeInGroup(tx, current.organizationId, newOrgUnitId, insertAfterVal, id);
      }

      await tx
        .update(positions)
        .set({
          name:         parsed.data.name,
          description:  parsed.data.description || null,
          orgUnitId:    newOrgUnitId,
          positionType: parsed.data.positionType || null,
          ...(newSortOrder !== undefined ? { sortOrder: newSortOrder } : {}),
          updatedAt:    new Date(),
        })
        .where(eq(positions.id, id));
    });

    revalidatePath("/positions");
    revalidatePath(`/positions/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("positions#updatePosition", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Delete ──────────────────────────────────────────────────

export async function deletePosition(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("positions:delete");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [current] = await db
      .select({ organizationId: positions.organizationId, name: positions.name })
      .from(positions)
      .where(eq(positions.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Албан тушаал олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ албан тушаалыг устгах эрх байхгүй." };
      }
    }

    // Block delete if any user_org_units references this position
    const [{ refCount }] = await db
      .select({ refCount: count() })
      .from(userOrgUnits)
      .where(eq(userOrgUnits.positionId, id));

    if (refCount > 0) {
      return {
        ok: false,
        error: `"${current.name}" албан тушаалд ${refCount} хэрэглэгч хавсаргасан байна. Эхлээд хэрэглэгчдийн хавсралтыг арилгана уу.`,
      };
    }

    await db.delete(positions).where(
      and(eq(positions.id, id), eq(positions.organizationId, current.organizationId))
    );

    revalidatePath("/positions");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("positions#deletePosition", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Move (swap sort_order with neighbour within same orgUnitId) ──

export async function movePosition(
  id: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  try {
    const session = await requirePermission("positions:update");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = await getSessionOrgId();

    const [pos] = await db
      .select({
        id: positions.id,
        organizationId: positions.organizationId,
        orgUnitId: positions.orgUnitId,
        sortOrder: positions.sortOrder,
      })
      .from(positions)
      .where(eq(positions.id, id))
      .limit(1);
    if (!pos) return { ok: false, error: "Албан тушаал олдсонгүй." };
    if (!superAdmin && pos.organizationId !== orgId) {
      return { ok: false, error: "Энэ албан тушаалыг зөөх эрх байхгүй." };
    }

    const siblings = await db
      .select({ id: positions.id, sortOrder: positions.sortOrder })
      .from(positions)
      .where(
        and(
          eq(positions.organizationId, pos.organizationId),
          pos.orgUnitId ? eq(positions.orgUnitId, pos.orgUnitId) : isNull(positions.orgUnitId),
        )
      )
      .orderBy(positions.sortOrder, positions.name);

    const idx = siblings.findIndex((s) => s.id === id);
    const neighborIdx = direction === "up" ? idx - 1 : idx + 1;
    if (neighborIdx < 0 || neighborIdx >= siblings.length) {
      return { ok: true, data: undefined };
    }

    // Swap in array, then normalize all siblings to compact 0,1,2,...
    // This prevents duplicate sortOrder values that cause inconsistent ordering.
    const arr = [...siblings];
    [arr[idx], arr[neighborIdx]] = [arr[neighborIdx], arr[idx]];

    await db.transaction(async (tx) => {
      for (let i = 0; i < arr.length; i++) {
        await tx
          .update(positions)
          .set({ sortOrder: i, updatedAt: new Date() })
          .where(eq(positions.id, arr[i].id));
      }
    });

    revalidatePath("/positions");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("positions#movePosition", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
