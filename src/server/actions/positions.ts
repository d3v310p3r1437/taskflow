"use server";

import { revalidatePath } from "next/cache";
import { eq, and, count, isNull, sql, ne } from "drizzle-orm";
import { db } from "@/db";
import { withOrg } from "@/db/with-org";
import { positions, orgUnits, userOrgUnits, employeeAppointments, meetingAssignmentTargets, positionShiftTypes } from "@/db/schema";
import { writeAuditLog } from "@/lib/audit";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { positionFormSchema } from "@/lib/validators/positions";
import { allInOrg } from "@/server/queries/same-org";
import { zodFieldErrors } from "./types";
import { liveMeetingTarget } from "@/lib/meetings/live";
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
      positionType: positions.positionType,
      // U-09: active people holding this position (one user may hold it in two units — counted once)
      headcount: sql<number>`(
        select count(distinct uou.user_id)::int from user_org_units uou
        join users u on u.id = uou.user_id
        where uou.position_id = ${positions.id} and u.organization_id = ${positions.organizationId} and u.is_active = true
      )`,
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
    const session = await requirePermission("positions:create");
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

    void writeAuditLog({
      organizationId: orgId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "position.created",
      targetType:     "position",
      targetId:       created.id,
      targetLabel:    parsed.data.name,
      summary:        `Албан тушаал "${parsed.data.name}" үүслээ`,
    });
    revalidatePath("/units");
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

    void writeAuditLog({
      organizationId: current.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "position.updated",
      targetType:     "position",
      targetId:       id,
      targetLabel:    parsed.data.name,
      summary:        `Албан тушаал "${parsed.data.name}" шинэчлэгдлээ`,
      metadata:       { unitChanged: oldOrgUnitId !== newOrgUnitId },
    });
    revalidatePath("/units");
    revalidatePath(`/positions/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("positions#updatePosition", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Delete ──────────────────────────────────────────────────

/** ORG-006: where a position is still referenced, as Mongolian phrases ("3 хэрэглэгчийн оноолт", …). */
async function positionUsages(id: string, orgId: string): Promise<string[]> {
  const [[uou], [apt], [mt], [shift]] = await Promise.all([
    db.select({ n: count() }).from(userOrgUnits).where(eq(userOrgUnits.positionId, id)),
    withOrg(orgId, (tx) => tx.select({ n: count() }).from(employeeAppointments).where(eq(employeeAppointments.positionId, id))),
    db.select({ n: count() }).from(meetingAssignmentTargets).where(and(eq(meetingAssignmentTargets.sourcePositionId, id), liveMeetingTarget)),
    db.select({ n: count() }).from(positionShiftTypes).where(eq(positionShiftTypes.positionId, id)),
  ]);
  const out: string[] = [];
  if (uou.n > 0)   out.push(`${uou.n} хэрэглэгчийн нэгжийн оноолт`);
  if (apt.n > 0)   out.push(`ХН-ийн ${apt.n} томилгоо (түүх орно)`);
  if (mt.n > 0)    out.push(`хурлын ${mt.n} үүрэг`);
  if (shift.n > 0) out.push("ээлжийн анхдагч тохиргоо");
  return out;
}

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

    // ORG-006: block while anything still points at the position — deleting would silently null
    // HR appointment history and meeting targets (FK set null) and drop shift defaults (cascade).
    const usages = await positionUsages(id, current.organizationId);
    if (usages.length > 0) {
      return {
        ok: false,
        error: `"${current.name}" албан тушаалыг устгах боломжгүй — ашиглагдаж байна: ${usages.join(", ")}. Эдгээрийг өөр албан тушаал руу шилжүүлсний дараа устгана уу.`,
      };
    }

    await db.delete(positions).where(
      and(eq(positions.id, id), eq(positions.organizationId, current.organizationId))
    );

    void writeAuditLog({
      organizationId: current.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "position.deleted",
      targetType:     "position",
      targetId:       id,
      targetLabel:    current.name,
      summary:        `Албан тушаал "${current.name}" устгагдлаа`,
    });

    revalidatePath("/units");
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

    revalidatePath("/units");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    logActionError("positions#movePosition", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}
