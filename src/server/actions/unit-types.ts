"use server";

import { revalidatePath } from "next/cache";
import { eq, and, max } from "drizzle-orm";
import { db } from "@/db";
import { unitTypes, orgUnits } from "@/db/schema";
import { requirePermission, requireAnyPermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { unitTypeFormSchema } from "@/lib/validators/unit-types";
import type { ActionResult } from "./types";
import { zodFieldErrors } from "./types";

function revalidate() {
  revalidatePath("/units/types");
  revalidatePath("/units");
}

// ── Read ────────────────────────────────────────────────────

/** Unit types of the caller's org; only a super-admin may read another org's (SEC-001 / ORG-001). */
export async function getUnitTypes(organizationId?: string) {
  const { session } = await requireAnyPermission(["units:list", "unit-types:list"]);
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = superAdmin && organizationId ? organizationId : await getSessionOrgId();
  return db
    .select()
    .from(unitTypes)
    .where(eq(unitTypes.organizationId, orgId))
    .orderBy(unitTypes.orderIndex, unitTypes.name);
}

export async function getUnitTypeById(id: string) {
  await requirePermission("unit-types:list");
  const [row] = await db.select().from(unitTypes).where(eq(unitTypes.id, id)).limit(1);
  return row ?? null;
}

// ── Create ──────────────────────────────────────────────────

export async function createUnitType(formData: FormData): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("unit-types:create");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgIdParam = formData.get("organizationId") as string | null;
    const organizationId = superAdmin && orgIdParam ? orgIdParam : await getSessionOrgId();

    const raw = {
      name:       formData.get("name") as string,
      icon:       (formData.get("icon") as string) || undefined,
      orderIndex: formData.get("orderIndex"),
      isActive:   formData.get("isActive") === "true",
    };

    const parsed = unitTypeFormSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    const [maxRow] = await db
      .select({ maxIdx: max(unitTypes.orderIndex) })
      .from(unitTypes)
      .where(eq(unitTypes.organizationId, organizationId));
    const nextOrderIndex = (maxRow?.maxIdx ?? -1) + 1;

    const [created] = await db
      .insert(unitTypes)
      .values({ organizationId, name: parsed.data.name, icon: parsed.data.icon || null, orderIndex: nextOrderIndex, isActive: parsed.data.isActive })
      .returning({ id: unitTypes.id });

    revalidate();
    return { ok: true, data: { id: created.id } };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Update ──────────────────────────────────────────────────

export async function updateUnitType(id: string, formData: FormData): Promise<ActionResult> {
  try {
    await requirePermission("unit-types:update");

    const raw = {
      name:       formData.get("name") as string,
      icon:       (formData.get("icon") as string) || undefined,
      orderIndex: formData.get("orderIndex"),
      isActive:   formData.get("isActive") === "true",
    };

    const parsed = unitTypeFormSchema.safeParse(raw);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.", fieldErrors: zodFieldErrors(parsed.error.issues) };
    }

    await db.update(unitTypes).set({ ...parsed.data, icon: parsed.data.icon || null, updatedAt: new Date() }).where(eq(unitTypes.id, id));
    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Move (swap order_index with neighbour) ───────────────────

export async function moveUnitType(
  id: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  try {
    await requirePermission("unit-types:update");

    const [ut] = await db
      .select({ id: unitTypes.id, organizationId: unitTypes.organizationId, orderIndex: unitTypes.orderIndex })
      .from(unitTypes)
      .where(eq(unitTypes.id, id))
      .limit(1);
    if (!ut) return { ok: false, error: "Нэгжийн төрөл олдсонгүй." };

    const siblings = await db
      .select({ id: unitTypes.id, orderIndex: unitTypes.orderIndex })
      .from(unitTypes)
      .where(eq(unitTypes.organizationId, ut.organizationId))
      .orderBy(unitTypes.orderIndex, unitTypes.name);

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
      await tx.update(unitTypes).set({ orderIndex: newCurrent, updatedAt: new Date() }).where(eq(unitTypes.id, id));
      await tx.update(unitTypes).set({ orderIndex: newNeighbor, updatedAt: new Date() }).where(eq(unitTypes.id, neighbor.id));
    });

    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Delete (blocked if in use) ───────────────────────────────

export async function deleteUnitType(id: string): Promise<ActionResult> {
  try {
    await requirePermission("unit-types:delete");

    const [inUse] = await db
      .select({ id: orgUnits.id })
      .from(orgUnits)
      .where(eq(orgUnits.unitTypeId, id))
      .limit(1);

    if (inUse) {
      return { ok: false, error: "Энэ нэгжийн төрлийг ашиглаж байгаа нэгж байгаа тул устгах боломжгүй." };
    }

    await db.delete(unitTypes).where(eq(unitTypes.id, id));
    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Toggle active ────────────────────────────────────────────

export async function toggleUnitTypeActive(id: string): Promise<ActionResult> {
  try {
    await requirePermission("unit-types:update");
    const [current] = await db.select({ isActive: unitTypes.isActive }).from(unitTypes).where(eq(unitTypes.id, id)).limit(1);
    if (!current) return { ok: false, error: "Нэгжийн төрөл олдсонгүй." };

    await db.update(unitTypes).set({ isActive: !current.isActive, updatedAt: new Date() }).where(eq(unitTypes.id, id));
    revalidate();
    return { ok: true, data: undefined };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
