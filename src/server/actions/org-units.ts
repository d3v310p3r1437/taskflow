"use server";

import { revalidatePath } from "next/cache";
import { eq, and, isNull, sql, inArray, max } from "drizzle-orm";
import { db } from "@/db";
import { orgUnits, userOrgUnits } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { orgUnitFormSchema } from "@/lib/validators/org-units";
import type { ActionResult } from "./types";
import { zodFieldErrors } from "./types";

// ── Helpers ─────────────────────────────────────────────────

/** All units for a given org, flat list ordered by order_index. */
export async function getOrgUnits(explicitOrgId?: string) {
  const organizationId = await resolveOrgId(explicitOrgId);
  return db
    .select()
    .from(orgUnits)
    .where(eq(orgUnits.organizationId, organizationId))
    .orderBy(orgUnits.orderIndex, orgUnits.name);
}

/** Same as getOrgUnits but includes member/manager counts per unit.
 *
 *  Uses two queries + in-memory merge to avoid Drizzle's missing table-qualifier
 *  bug in correlated sql-template subqueries.
 */
export async function getOrgUnitsWithCounts(explicitOrgId?: string) {
  const organizationId = await resolveOrgId(explicitOrgId);
  const units = await db
    .select()
    .from(orgUnits)
    .where(eq(orgUnits.organizationId, organizationId))
    .orderBy(orgUnits.orderIndex, orgUnits.name);

  if (units.length === 0) return [];

  const unitIds = units.map((u) => u.id);

  const counts = await db
    .select({
      orgUnitId:    userOrgUnits.orgUnitId,
      memberCount:  sql<number>`cast(count(*) as integer)`.as("member_count"),
      managerCount: sql<number>`cast(count(*) filter (where "is_manager" = true) as integer)`.as("manager_count"),
    })
    .from(userOrgUnits)
    .where(inArray(userOrgUnits.orgUnitId, unitIds))
    .groupBy(userOrgUnits.orgUnitId);

  const countMap = new Map(counts.map((c) => [c.orgUnitId, c]));

  return units.map((u) => ({
    ...u,
    memberCount:  Number(countMap.get(u.id)?.memberCount  ?? 0),
    managerCount: Number(countMap.get(u.id)?.managerCount ?? 0),
  }));
}

/** Resolve which org to show — super-admins pass an explicit orgId. */
async function resolveOrgId(explicitOrgId?: string): Promise<string> {
  const session = await requirePermission("units:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  if (superAdmin && explicitOrgId) return explicitOrgId;
  return getSessionOrgId();
}

/** Returns true if record belongs to session org, or caller is super-admin. */
function assertOrg(
  record: { organizationId: string },
  superAdmin: boolean,
  sessionOrgId: string
): boolean {
  return superAdmin || record.organizationId === sessionOrgId;
}

/** Collect all descendant IDs of a unit (recursive, in-memory from flat list). */
function collectDescendantIds(
  allUnits: { id: string; parentId: string | null }[],
  rootId: string
): string[] {
  const ids: string[] = [];
  const queue = [rootId];
  while (queue.length) {
    const current = queue.shift()!;
    const children = allUnits.filter((u) => u.parentId === current);
    for (const child of children) {
      ids.push(child.id);
      queue.push(child.id);
    }
  }
  return ids;
}

function revalidate() {
  revalidatePath("/units");
}

// ── Create ──────────────────────────────────────────────────

export async function createOrgUnit(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("units:create");

    const raw = {
      name:       formData.get("name") as string,
      code:       (formData.get("code") as string) || undefined,
      unitTypeId: (formData.get("unitTypeId") as string) || null,
      parentId:   (formData.get("parentId") as string) || null,
      orderIndex: formData.get("orderIndex"),
      isActive:   formData.get("isActive") === "true",
    };

    const parsed = orgUnitFormSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const superAdmin = await isSuperAdmin(session.user.id);
    const orgIdParam = formData.get("organizationId") as string | null;
    const organizationId =
      superAdmin && orgIdParam ? orgIdParam : await getSessionOrgId();

    // Validate parentId belongs to same org
    if (parsed.data.parentId) {
      const [parent] = await db
        .select({ organizationId: orgUnits.organizationId })
        .from(orgUnits)
        .where(eq(orgUnits.id, parsed.data.parentId))
        .limit(1);
      if (!parent || parent.organizationId !== organizationId) {
        return { ok: false, error: "Эцэг нэгж энэ байгууллагад харьяалагддаггүй." };
      }
    }

    // Auto-assign order_index: MAX within same org + parent scope + 1
    const [maxRow] = await db
      .select({ maxIdx: max(orgUnits.orderIndex) })
      .from(orgUnits)
      .where(
        and(
          eq(orgUnits.organizationId, organizationId),
          parsed.data.parentId
            ? eq(orgUnits.parentId, parsed.data.parentId)
            : isNull(orgUnits.parentId)
        )
      );
    const nextOrderIndex = (maxRow?.maxIdx ?? -1) + 1;

    const [created] = await db
      .insert(orgUnits)
      .values({
        organizationId,
        name:       parsed.data.name,
        code:       parsed.data.code || null,
        unitTypeId: parsed.data.unitTypeId ?? null,
        parentId:   parsed.data.parentId ?? null,
        orderIndex: nextOrderIndex,
        isActive:   parsed.data.isActive,
      })
      .returning({ id: orgUnits.id });

    revalidate();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Update ──────────────────────────────────────────────────

export async function updateOrgUnit(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("units:update");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = await getSessionOrgId();

    const [current] = await db
      .select()
      .from(orgUnits)
      .where(eq(orgUnits.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Нэгж олдсонгүй." };
    if (!assertOrg(current, superAdmin, orgId)) {
      return { ok: false, error: "Энэ нэгжийг засах эрх байхгүй." };
    }

    const raw = {
      name:       formData.get("name") as string,
      code:       (formData.get("code") as string) || undefined,
      unitTypeId: (formData.get("unitTypeId") as string) || null,
      parentId:   (formData.get("parentId") as string) || null,
      orderIndex: formData.get("orderIndex"),
      isActive:   formData.get("isActive") === "true",
    };

    const parsed = orgUnitFormSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    // Guard: can't set itself as parent
    if (parsed.data.parentId === id) {
      return { ok: false, error: "Нэгж өөрийгөө эцэг нэгж болгож болохгүй." };
    }

    // Guard: can't set a descendant as parent (circular reference)
    if (parsed.data.parentId) {
      const allUnits = await db
        .select({ id: orgUnits.id, parentId: orgUnits.parentId })
        .from(orgUnits)
        .where(eq(orgUnits.organizationId, current.organizationId));
      const descendants = collectDescendantIds(allUnits, id);
      if (descendants.includes(parsed.data.parentId)) {
        return { ok: false, error: "Удам нэгжийг эцэг нэгж болгож болохгүй." };
      }
    }

    await db
      .update(orgUnits)
      .set({
        name:       parsed.data.name,
        code:       parsed.data.code || null,
        unitTypeId: parsed.data.unitTypeId ?? null,
        parentId:   parsed.data.parentId ?? null,
        orderIndex: parsed.data.orderIndex,
        isActive:   parsed.data.isActive,
        updatedAt:  new Date(),
      })
      .where(eq(orgUnits.id, id));

    revalidate();
    revalidatePath(`/units/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Toggle active (cascade-disable children) ────────────────

export async function toggleOrgUnitActive(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("units:toggle");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = await getSessionOrgId();

    const [current] = await db
      .select()
      .from(orgUnits)
      .where(eq(orgUnits.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Нэгж олдсонгүй." };
    if (!assertOrg(current, superAdmin, orgId)) {
      return { ok: false, error: "Энэ нэгжийн идэвхийг өөрчлөх эрх байхгүй." };
    }

    const nowActive = !current.isActive;

    if (!nowActive) {
      // Disabling → cascade-disable all descendants
      const allUnits = await db
        .select({ id: orgUnits.id, parentId: orgUnits.parentId })
        .from(orgUnits)
        .where(eq(orgUnits.organizationId, current.organizationId));

      const descendantIds = collectDescendantIds(allUnits, id);
      const idsToDisable = [id, ...descendantIds];

      // Batch update in chunks to avoid huge IN clauses
      for (const unitId of idsToDisable) {
        await db
          .update(orgUnits)
          .set({ isActive: false, updatedAt: new Date() })
          .where(eq(orgUnits.id, unitId));
      }
    } else {
      // Enabling → only enable this unit (children stay as-is)
      await db
        .update(orgUnits)
        .set({ isActive: true, updatedAt: new Date() })
        .where(eq(orgUnits.id, id));
    }

    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Move (swap order_index with neighbour) ───────────────────

export async function moveOrgUnit(
  id: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  try {
    const session = await requirePermission("units:update");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = await getSessionOrgId();

    const [unit] = await db
      .select({ id: orgUnits.id, organizationId: orgUnits.organizationId, parentId: orgUnits.parentId, orderIndex: orgUnits.orderIndex })
      .from(orgUnits)
      .where(eq(orgUnits.id, id))
      .limit(1);
    if (!unit) return { ok: false, error: "Нэгж олдсонгүй." };
    if (!assertOrg(unit, superAdmin, orgId)) {
      return { ok: false, error: "Энэ нэгжийг зөөх эрх байхгүй." };
    }

    const siblings = await db
      .select({ id: orgUnits.id, orderIndex: orgUnits.orderIndex })
      .from(orgUnits)
      .where(
        and(
          eq(orgUnits.organizationId, unit.organizationId),
          unit.parentId ? eq(orgUnits.parentId, unit.parentId) : isNull(orgUnits.parentId)
        )
      )
      .orderBy(orgUnits.orderIndex, orgUnits.name);

    const pos = siblings.findIndex((s) => s.id === id);
    const neighborPos = direction === "up" ? pos - 1 : pos + 1;
    if (neighborPos < 0 || neighborPos >= siblings.length) {
      return { ok: true, data: undefined };
    }

    const current = siblings[pos];
    const neighbor = siblings[neighborPos];
    const newCurrent = current.orderIndex === neighbor.orderIndex ? neighborPos : neighbor.orderIndex;
    const newNeighbor = current.orderIndex === neighbor.orderIndex ? pos : current.orderIndex;

    await db.transaction(async (tx) => {
      await tx.update(orgUnits).set({ orderIndex: newCurrent, updatedAt: new Date() }).where(eq(orgUnits.id, id));
      await tx.update(orgUnits).set({ orderIndex: newNeighbor, updatedAt: new Date() }).where(eq(orgUnits.id, neighbor.id));
    });

    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Delete (blocked if has children) ────────────────────────

export async function deleteOrgUnit(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("units:delete");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = await getSessionOrgId();

    const [unit] = await db
      .select({ organizationId: orgUnits.organizationId })
      .from(orgUnits)
      .where(eq(orgUnits.id, id))
      .limit(1);
    if (!unit) return { ok: false, error: "Нэгж олдсонгүй." };
    if (!assertOrg(unit, superAdmin, orgId)) {
      return { ok: false, error: "Энэ нэгжийг устгах эрх байхгүй." };
    }

    const [childCount] = await db
      .select({ count: orgUnits.id })
      .from(orgUnits)
      .where(eq(orgUnits.parentId, id))
      .limit(1);

    if (childCount) {
      return {
        ok: false,
        error:
          "Энэ нэгжид харьяалагдах дэд нэгж байгаа тул устгах боломжгүй. " +
          "Эхлээд дэд нэгжүүдийг шилжүүлэх эсвэл устгана уу.",
      };
    }

    await db.delete(orgUnits).where(eq(orgUnits.id, id));
    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Read single ──────────────────────────────────────────────

export async function getOrgUnitById(id: string) {
  const session = await requirePermission("units:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = await getSessionOrgId();
  const [unit] = await db
    .select()
    .from(orgUnits)
    .where(eq(orgUnits.id, id))
    .limit(1);
  if (!unit || !assertOrg(unit, superAdmin, orgId)) return null;
  return unit;
}
