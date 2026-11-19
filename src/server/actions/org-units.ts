"use server";

import { revalidatePath } from "next/cache";
import { eq, and, isNull, isNotNull, ne, sql, inArray, max, count } from "drizzle-orm";
import { db } from "@/db";
import {
  orgUnits, userOrgUnits, unitTypes, safetyBriefings, leaveOverlapRules, leaveConflictPairs, announcementTargets,
  announcements,
} from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { orgUnitFormSchema } from "@/lib/validators/org-units";
import { collectDescendantIds, checkParentSelf, checkParentCycle } from "@/lib/org-structure/tree";
import { checkUnitDeletable } from "@/lib/org-structure/delete-guard";
import { allInOrg } from "@/server/queries/same-org";
import { writeAuditLog } from "@/lib/audit";
import type { ActionResult } from "./types";
import { actionErrorMessage, logActionError } from "./types";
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
    // ORG-003: unit type must belong to the same org
    if (!(await allInOrg(unitTypes, parsed.data.unitTypeId, organizationId))) {
      return { ok: false, error: "Нэгжийн төрөл энэ байгууллагад харьяалагддаггүй." };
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

    void writeAuditLog({
      organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "org_unit.created",
      targetType:     "org_unit",
      targetId:       created.id,
      targetLabel:    parsed.data.name,
      summary:        `Нэгж "${parsed.data.name}" үүслээ`,
      metadata:       { parentId: parsed.data.parentId ?? null },
    });
    revalidate();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    logActionError("org-units#createOrgUnit", err);
    return { ok: false, error: actionErrorMessage(err) };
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
    const selfError = checkParentSelf(id, parsed.data.parentId);
    if (selfError) {
      return { ok: false, error: selfError };
    }

    // Guard: can't set a descendant as parent (circular reference)
    if (parsed.data.parentId) {
      const allUnits = await db
        .select({ id: orgUnits.id, parentId: orgUnits.parentId })
        .from(orgUnits)
        .where(eq(orgUnits.organizationId, current.organizationId));
      // Also rejects a parent outside this org (ORG-003)
      const cycleError = checkParentCycle(id, parsed.data.parentId, allUnits);
      if (cycleError) {
        return { ok: false, error: cycleError };
      }
    }
    // ORG-003: unit type must belong to the unit's org
    if (!(await allInOrg(unitTypes, parsed.data.unitTypeId, current.organizationId))) {
      return { ok: false, error: "Нэгжийн төрөл энэ байгууллагад харьяалагддаггүй." };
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

    void writeAuditLog({
      organizationId: current.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "org_unit.updated",
      targetType:     "org_unit",
      targetId:       id,
      targetLabel:    parsed.data.name,
      summary:        `Нэгж "${parsed.data.name}"-ийн мэдээлэл шинэчлэгдлээ`,
      metadata:       { parentChanged: (parsed.data.parentId ?? null) !== current.parentId, isActive: parsed.data.isActive },
    });
    revalidate();
    revalidatePath(`/units/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("org-units#updateOrgUnit", err);
    return { ok: false, error: actionErrorMessage(err) };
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

      await db
        .update(orgUnits)
        .set({ isActive: false, updatedAt: new Date() })
        .where(inArray(orgUnits.id, idsToDisable));
    } else {
      // Enabling → only enable this unit (children stay as-is)
      await db
        .update(orgUnits)
        .set({ isActive: true, updatedAt: new Date() })
        .where(eq(orgUnits.id, id));
    }

    void writeAuditLog({
      organizationId: current.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         nowActive ? "org_unit.activated" : "org_unit.deactivated",
      targetType:     "org_unit",
      targetId:       id,
      targetLabel:    current.name,
      summary:        nowActive ? `Нэгж "${current.name}"-ийг идэвхжүүллээ` : `Нэгж "${current.name}" (дэд нэгжүүдийн хамт) идэвхгүй боллоо`,
    });
    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("org-units#toggleOrgUnitActive", err);
    return { ok: false, error: actionErrorMessage(err) };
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

    void writeAuditLog({
      organizationId: unit.organizationId,
      actorUserId:    session.user.id,
      actorName:      session.user.name ?? null,
      action:         "org_unit.moved",
      targetType:     "org_unit",
      targetId:       id,
      summary:        direction === "up" ? "Нэгжийн дарааллыг дээшлүүллээ" : "Нэгжийн дарааллыг доошлууллаа",
    });
    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("org-units#moveOrgUnit", err);
    return { ok: false, error: actionErrorMessage(err) };
  }
}

// ── Delete (blocked while anything would cascade away — ORG-002) ──

export async function deleteOrgUnit(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("units:delete");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = await getSessionOrgId();

    const [unit] = await db
      .select({ organizationId: orgUnits.organizationId, name: orgUnits.name })
      .from(orgUnits)
      .where(eq(orgUnits.id, id))
      .limit(1);
    if (!unit) return { ok: false, error: "Нэгж олдсонгүй." };
    if (!assertOrg(unit, superAdmin, orgId)) {
      return { ok: false, error: "Энэ нэгжийг устгах эрх байхгүй." };
    }

    const blocked = await db.transaction(async (tx) => {
      // Lock the unit row so a concurrent assignment can't slip in between the check and the delete.
      await tx.execute(sql`select 1 from org_units where id = ${id} for update`);
      const n = async (q: Promise<{ n: number }[]>) => Number((await q)[0]?.n ?? 0);
      const children = await n(tx.select({ n: count() }).from(orgUnits).where(eq(orgUnits.parentId, id)));
      const members = await n(tx.select({ n: count() }).from(userOrgUnits).where(eq(userOrgUnits.orgUnitId, id)));
      const briefings = await n(tx.select({ n: count() }).from(safetyBriefings)
        .where(and(eq(safetyBriefings.orgUnitId, id), isNotNull(safetyBriefings.content), ne(safetyBriefings.content, ""))));
      const overlap = await n(tx.select({ n: count() }).from(leaveOverlapRules).where(eq(leaveOverlapRules.orgUnitId, id)));
      const pairs = await n(tx.select({ n: count() }).from(leaveConflictPairs).where(eq(leaveConflictPairs.orgUnitId, id)));
      // Only live announcements block; targets of archived ones (never editable again) cascade away.
      const targets = await n(
        tx.select({ n: count() })
          .from(announcementTargets)
          .innerJoin(announcements, eq(announcementTargets.announcementId, announcements.id))
          .where(and(eq(announcementTargets.orgUnitId, id), eq(announcements.isArchived, false))),
      );
      const reason = checkUnitDeletable({
        children, members, briefings, leaveRules: overlap + pairs, announcementTargets: targets,
      });
      if (reason) return reason;
      await tx.delete(orgUnits).where(eq(orgUnits.id, id));
      return null;
    });
    if (blocked) return { ok: false, error: blocked };

    void writeAuditLog({
      organizationId: unit.organizationId,
      actorUserId: session.user.id,
      actorName: session.user.name ?? null,
      action: "org_unit.deleted",
      targetType: "org_unit",
      targetId: id,
      targetLabel: unit.name,
      summary: `"${unit.name}" нэгжийг устгав`,
    });
    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    logActionError("org-units#deleteOrgUnit", err);
    return { ok: false, error: actionErrorMessage(err) };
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
