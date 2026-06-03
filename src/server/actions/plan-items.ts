"use server";

import { revalidatePath } from "next/cache";
import { eq, and, isNull, ne, count, max } from "drizzle-orm";
import { db } from "@/db";
import { plans, planItems, planItemCollaborators, users, evaluations } from "@/db/schema";
import { requirePermission, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { planItemCreateSchema, planItemFormSchema } from "@/lib/validators/plan-items";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────

export type CollaboratorInfo = {
  id: string;
  name: string | null;
  avatarUrl: string | null;
};

export type PlanItemRow = {
  id: string;
  planId: string;
  parentId: string | null;
  title: string;
  description: string | null;
  baseline: string | null;
  targetDescription: string | null;
  targetValue: string | null;
  unitOfMeasure: string | null;
  weight: string;
  orderIndex: number;
  status: "not_started" | "in_progress" | "done";
  ownerId: string | null;
  dueDate: string | null;
  createdAt: Date;
  updatedAt: Date;
  ownerName: string | null;
  ownerAvatar: string | null;
  collaborators: CollaboratorInfo[];
};

// ── Helpers ───────────────────────────────────────────────────

async function getPlanScoped(planId: string) {
  const session = await requirePermission("plans:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  const [plan] = await db
    .select({
      id: plans.id,
      organizationId: plans.organizationId,
      usesWeighting: plans.usesWeighting,
      status: plans.status,
    })
    .from(plans)
    .where(eq(plans.id, planId))
    .limit(1);

  if (!plan) return null;

  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (plan.organizationId !== orgId) return null;
  }

  return { plan, session, superAdmin };
}

/** Check sibling weight sum; returns error string if >100, null if OK. */
async function checkSiblingWeight(
  planId: string,
  parentId: string | null,
  newWeight: number,
  excludeItemId?: string
): Promise<string | null> {
  const conditions = [
    eq(planItems.planId, planId),
    parentId === null ? isNull(planItems.parentId) : eq(planItems.parentId, parentId),
  ];
  if (excludeItemId) conditions.push(ne(planItems.id, excludeItemId));

  const siblings = await db
    .select({ weight: planItems.weight })
    .from(planItems)
    .where(and(...conditions));

  const siblingSum = siblings.reduce((acc, s) => acc + parseFloat(s.weight ?? "0"), 0);
  if (siblingSum + newWeight > 100.005) {
    const available = Math.max(0, 100 - siblingSum);
    return `Зорилтын жин хэтэрлээ. Нэмэх боломжтой: ${available.toFixed(1)}%`;
  }
  return null;
}

/** Return all descendant IDs (for circular ref prevention). */
function collectDescendants(allItems: { id: string; parentId: string | null }[], rootId: string): Set<string> {
  const result = new Set<string>();
  const queue = [rootId];
  while (queue.length) {
    const cur = queue.shift()!;
    for (const item of allItems) {
      if (item.parentId === cur) {
        result.add(item.id);
        queue.push(item.id);
      }
    }
  }
  return result;
}

/** Extract and validate collaborator IDs from FormData; filters owner out server-side. */
function extractCollaboratorIds(formData: FormData, ownerId: string | null): string[] {
  const raw = formData.getAll("collaboratorIds") as string[];
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  return raw
    .filter((id) => id && uuidRegex.test(id) && id !== ownerId);
}

/** Save collaborators: delete existing then insert new ones. */
async function saveCollaborators(planItemId: string, collaboratorIds: string[]) {
  await db.delete(planItemCollaborators).where(eq(planItemCollaborators.planItemId, planItemId));
  if (collaboratorIds.length > 0) {
    await db.insert(planItemCollaborators).values(
      collaboratorIds.map((userId) => ({ planItemId, userId }))
    );
  }
}

// ── Read ──────────────────────────────────────────────────────

export async function getPlanItems(planId: string): Promise<PlanItemRow[] | null> {
  const ctx = await getPlanScoped(planId);
  if (!ctx) return null;

  const [rows, collabRows] = await Promise.all([
    db
      .select({
        id: planItems.id,
        planId: planItems.planId,
        parentId: planItems.parentId,
        title: planItems.title,
        description: planItems.description,
        baseline: planItems.baseline,
        targetDescription: planItems.targetDescription,
        targetValue: planItems.targetValue,
        unitOfMeasure: planItems.unitOfMeasure,
        weight: planItems.weight,
        orderIndex: planItems.orderIndex,
        status: planItems.status,
        ownerId: planItems.ownerId,
        dueDate: planItems.dueDate,
        createdAt: planItems.createdAt,
        updatedAt: planItems.updatedAt,
        ownerName: users.name,
        ownerAvatar: users.avatarUrl,
      })
      .from(planItems)
      .leftJoin(users, eq(planItems.ownerId, users.id))
      .where(eq(planItems.planId, planId))
      .orderBy(planItems.orderIndex, planItems.createdAt),

    db
      .select({
        planItemId: planItemCollaborators.planItemId,
        userId: users.id,
        name: users.name,
        avatarUrl: users.avatarUrl,
      })
      .from(planItemCollaborators)
      .innerJoin(users, eq(planItemCollaborators.userId, users.id))
      .innerJoin(planItems, eq(planItemCollaborators.planItemId, planItems.id))
      .where(eq(planItems.planId, planId)),
  ]);

  const collabMap = new Map<string, CollaboratorInfo[]>();
  for (const c of collabRows) {
    const list = collabMap.get(c.planItemId) ?? [];
    list.push({ id: c.userId, name: c.name, avatarUrl: c.avatarUrl });
    collabMap.set(c.planItemId, list);
  }

  return rows.map((row) => ({
    ...row,
    collaborators: collabMap.get(row.id) ?? [],
  })) as PlanItemRow[];
}

// ── Create ────────────────────────────────────────────────────

export async function createPlanItem(
  planId: string,
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await getPlanScoped(planId);
    if (!ctx) return { ok: false, error: "Төлөвлөгөө олдсонгүй." };
    await requirePermission("plan-items:create");

    const raw = {
      planId,
      title:             formData.get("title") as string,
      description:       (formData.get("description") as string) || undefined,
      baseline:          (formData.get("baseline") as string) || undefined,
      targetDescription: (formData.get("targetDescription") as string) || undefined,
      targetValue:       formData.get("targetValue") || null,
      unitOfMeasure:     (formData.get("unitOfMeasure") as string) || undefined,
      weight:            formData.get("weight") ?? 0,
      orderIndex:        formData.get("orderIndex") ?? 0,
      parentId:          formData.get("parentId") || null,
      ownerId:           formData.get("ownerId") || null,
      dueDate:           formData.get("dueDate") || null,
      status:            (formData.get("status") as string) || "not_started",
    };

    const parsed = planItemCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;

    if (d.parentId) {
      const [parent] = await db
        .select({ planId: planItems.planId })
        .from(planItems)
        .where(eq(planItems.id, d.parentId))
        .limit(1);
      if (!parent || parent.planId !== planId) {
        return { ok: false, error: "Сонгосон эцэс зорилт энэ төлөвлөгөөнд байхгүй." };
      }
    }

    if (ctx.plan.usesWeighting) {
      const weightErr = await checkSiblingWeight(planId, d.parentId ?? null, d.weight);
      if (weightErr) {
        return { ok: false, error: weightErr, fieldErrors: { weight: weightErr } };
      }
    }

    // Auto-assign order_index: MAX within same plan + parent scope + 1
    const [maxRow] = await db
      .select({ maxIdx: max(planItems.orderIndex) })
      .from(planItems)
      .where(
        and(
          eq(planItems.planId, planId),
          d.parentId
            ? eq(planItems.parentId, d.parentId)
            : isNull(planItems.parentId)
        )
      );
    const nextOrderIndex = (maxRow?.maxIdx ?? -1) + 1;

    const [created] = await db
      .insert(planItems)
      .values({
        planId,
        parentId:          d.parentId ?? null,
        title:             d.title,
        description:       d.description || null,
        baseline:          d.baseline || null,
        targetDescription: d.targetDescription || null,
        targetValue:       d.targetValue !== null ? String(d.targetValue) : null,
        unitOfMeasure:     d.unitOfMeasure || null,
        weight:            String(d.weight),
        orderIndex:        nextOrderIndex,
        status:            d.status,
        ownerId:           d.ownerId ?? null,
        dueDate:           d.dueDate ?? null,
      })
      .returning({ id: planItems.id });

    const collaboratorIds = extractCollaboratorIds(formData, d.ownerId ?? null);
    await saveCollaborators(created.id, collaboratorIds);

    revalidatePath(`/plans/${planId}`);
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Update ────────────────────────────────────────────────────

export async function updatePlanItem(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    await requirePermission("plan-items:update");

    const [item] = await db
      .select({
        id: planItems.id,
        planId: planItems.planId,
        parentId: planItems.parentId,
      })
      .from(planItems)
      .where(eq(planItems.id, id))
      .limit(1);
    if (!item) return { ok: false, error: "Зорилт олдсонгүй." };

    const ctx = await getPlanScoped(item.planId);
    if (!ctx) return { ok: false, error: "Зорилт олдсонгүй." };

    const raw = {
      title:             formData.get("title") as string,
      description:       (formData.get("description") as string) || undefined,
      baseline:          (formData.get("baseline") as string) || undefined,
      targetDescription: (formData.get("targetDescription") as string) || undefined,
      targetValue:       formData.get("targetValue") || null,
      unitOfMeasure:     (formData.get("unitOfMeasure") as string) || undefined,
      weight:            formData.get("weight") ?? 0,
      orderIndex:        formData.get("orderIndex") ?? 0,
      parentId:          formData.get("parentId") || null,
      ownerId:           formData.get("ownerId") || null,
      dueDate:           formData.get("dueDate") || null,
      status:            (formData.get("status") as string) || "not_started",
    };

    const parsed = planItemFormSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;
    const newParentId = d.parentId ?? null;

    if (newParentId === id) {
      return { ok: false, error: "Зорилт өөрийгөө эцэс зорилт болгох боломжгүй." };
    }
    if (newParentId) {
      const allSiblings = await db
        .select({ id: planItems.id, parentId: planItems.parentId })
        .from(planItems)
        .where(eq(planItems.planId, item.planId));
      const descendants = collectDescendants(allSiblings, id);
      if (descendants.has(newParentId)) {
        return { ok: false, error: "Дэд зорилтыг эцэс зорилт болгох боломжгүй (тойрог холбоос)." };
      }
    }

    if (ctx.plan.usesWeighting) {
      const weightErr = await checkSiblingWeight(item.planId, newParentId, d.weight, id);
      if (weightErr) {
        return { ok: false, error: weightErr, fieldErrors: { weight: weightErr } };
      }
    }

    await db
      .update(planItems)
      .set({
        parentId:          newParentId,
        title:             d.title,
        description:       d.description || null,
        baseline:          d.baseline || null,
        targetDescription: d.targetDescription || null,
        targetValue:       d.targetValue !== null ? String(d.targetValue) : null,
        unitOfMeasure:     d.unitOfMeasure || null,
        weight:            String(d.weight),
        orderIndex:        d.orderIndex,
        status:            d.status,
        ownerId:           d.ownerId ?? null,
        dueDate:           d.dueDate ?? null,
        updatedAt:         new Date(),
      })
      .where(eq(planItems.id, id));

    const collaboratorIds = extractCollaboratorIds(formData, d.ownerId ?? null);
    await saveCollaborators(id, collaboratorIds);

    revalidatePath(`/plans/${item.planId}`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Move (swap order_index with neighbour) ────────────────────

export async function movePlanItem(
  id: string,
  direction: "up" | "down"
): Promise<ActionResult> {
  try {
    await requirePermission("plan-items:update");

    const [item] = await db
      .select({ id: planItems.id, planId: planItems.planId, parentId: planItems.parentId, orderIndex: planItems.orderIndex })
      .from(planItems)
      .where(eq(planItems.id, id))
      .limit(1);
    if (!item) return { ok: false, error: "Зорилт олдсонгүй." };

    const siblings = await db
      .select({ id: planItems.id, orderIndex: planItems.orderIndex })
      .from(planItems)
      .where(
        and(
          eq(planItems.planId, item.planId),
          item.parentId ? eq(planItems.parentId, item.parentId) : isNull(planItems.parentId)
        )
      )
      .orderBy(planItems.orderIndex, planItems.createdAt);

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
      await tx.update(planItems).set({ orderIndex: newCurrent, updatedAt: new Date() }).where(eq(planItems.id, id));
      await tx.update(planItems).set({ orderIndex: newNeighbor, updatedAt: new Date() }).where(eq(planItems.id, neighbor.id));
    });

    revalidatePath(`/plans/${item.planId}`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Delete ────────────────────────────────────────────────────

export async function deletePlanItem(id: string): Promise<ActionResult> {
  try {
    await requirePermission("plan-items:delete");

    const [item] = await db
      .select({ id: planItems.id, planId: planItems.planId, title: planItems.title })
      .from(planItems)
      .where(eq(planItems.id, id))
      .limit(1);
    if (!item) return { ok: false, error: "Зорилт олдсонгүй." };

    const ctx = await getPlanScoped(item.planId);
    if (!ctx) return { ok: false, error: "Зорилт олдсонгүй." };

    const [{ childCount }] = await db
      .select({ childCount: count() })
      .from(planItems)
      .where(eq(planItems.parentId, id));

    if (childCount > 0) {
      return {
        ok: false,
        error: `"${item.title}" зорилт дэд зорилттой тул устгах боломжгүй. Эхлээд дэд зорилтуудыг устгана уу.`,
      };
    }

    await db.delete(evaluations).where(
      and(eq(evaluations.targetType, "plan_item"), eq(evaluations.targetId, id))
    );
    await db.delete(planItems).where(eq(planItems.id, id));

    revalidatePath(`/plans/${item.planId}`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Get org users for owner/collaborator select ───────────────

export async function getPlanOrgUsers(planId: string): Promise<{ id: string; name: string; avatarUrl: string | null }[] | null> {
  const ctx = await getPlanScoped(planId);
  if (!ctx) return null;

  const rows = await db
    .select({ id: users.id, name: users.name, avatarUrl: users.avatarUrl })
    .from(users)
    .where(eq(users.organizationId, ctx.plan.organizationId));

  return rows;
}
