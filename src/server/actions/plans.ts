"use server";

import { revalidatePath } from "next/cache";
import { eq, desc, and, isNull, count } from "drizzle-orm";
import { db } from "@/db";
import { plans, orgUnits, users, planItems, evaluations } from "@/db/schema";
import { requirePermission, requireSession, isSuperAdmin, getSessionOrgId } from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { planCreateSchema, planUpdateSchema, changePlanStatusSchema } from "@/lib/validators/plans";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Read ─────────────────────────────────────────────────────

export async function getPlans(orgIdOverride?: string) {
  const session = await requirePermission("plans:list");
  const superAdmin = await isSuperAdmin(session.user.id);
  const orgId = orgIdOverride && superAdmin ? orgIdOverride : superAdmin ? null : await getSessionOrgId();

  const rows = await db
    .select({
      id: plans.id,
      organizationId: plans.organizationId,
      orgUnitId: plans.orgUnitId,
      title: plans.title,
      description: plans.description,
      periodType: plans.periodType,
      periodYear: plans.periodYear,
      periodQuarter: plans.periodQuarter,
      periodMonth: plans.periodMonth,
      startDate: plans.startDate,
      endDate: plans.endDate,
      status: plans.status,
      usesWeighting: plans.usesWeighting,
      createdBy: plans.createdBy,
      createdAt: plans.createdAt,
      updatedAt: plans.updatedAt,
      orgUnitName: orgUnits.name,
      createdByName: users.name,
    })
    .from(plans)
    .leftJoin(orgUnits, eq(plans.orgUnitId, orgUnits.id))
    .leftJoin(users, eq(plans.createdBy, users.id))
    .where(orgId ? eq(plans.organizationId, orgId) : undefined)
    .orderBy(desc(plans.periodYear), desc(plans.createdAt));

  return rows;
}

export async function getPlanById(id: string) {
  const session = await requirePermission("plans:list");
  const superAdmin = await isSuperAdmin(session.user.id);

  const [row] = await db
    .select()
    .from(plans)
    .where(eq(plans.id, id))
    .limit(1);

  if (!row) return null;
  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (row.organizationId !== orgId) return null;
  }
  return row;
}

// ── Create ────────────────────────────────────────────────────

export async function createPlan(
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requirePermission("plans:create");
    const superAdmin = await isSuperAdmin(session.user.id);
    const orgId = superAdmin
      ? ((formData.get("organizationId") as string) ?? (await getSessionOrgId()))
      : await getSessionOrgId();

    const raw = {
      title:          formData.get("title") as string,
      description:    (formData.get("description") as string) || undefined,
      periodType:     formData.get("periodType") as string,
      periodYear:     formData.get("periodYear"),
      periodQuarter:  formData.get("periodQuarter") || undefined,
      periodMonth:    formData.get("periodMonth") || undefined,
      orgUnitId:      (formData.get("orgUnitId") as string) || undefined,
      startDate:      formData.get("startDate") as string,
      endDate:        formData.get("endDate") as string,
      usesWeighting:  formData.get("usesWeighting") === "true",
      status:         (formData.get("status") as string) || "draft",
      organizationId: orgId,
      createdBy:      session.user.id,
    };

    const parsed = planCreateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;
    const [created] = await db
      .insert(plans)
      .values({
        organizationId: d.organizationId,
        orgUnitId:      d.orgUnitId ?? null,
        title:          d.title,
        description:    d.description || null,
        periodType:     d.periodType,
        periodYear:     d.periodYear,
        periodQuarter:  d.periodQuarter ?? null,
        periodMonth:    d.periodMonth ?? null,
        startDate:      d.startDate,
        endDate:        d.endDate,
        status:         d.status,
        usesWeighting:  d.usesWeighting,
        createdBy:      d.createdBy,
      })
      .returning({ id: plans.id });

    revalidatePath("/plans");
    return { ok: true, data: { id: created.id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Update ────────────────────────────────────────────────────

export async function updatePlan(
  id: string,
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("plans:update");
    const superAdmin = await isSuperAdmin(session.user.id);

    const [current] = await db
      .select({ organizationId: plans.organizationId, status: plans.status })
      .from(plans)
      .where(eq(plans.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Төлөвлөгөө олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ төлөвлөгөөг засах эрх байхгүй." };
      }
    }

    if (current.status === "closed") {
      return { ok: false, error: "Хаагдсан төлөвлөгөөг засах боломжгүй." };
    }

    const raw = {
      title:         formData.get("title") as string,
      description:   (formData.get("description") as string) || undefined,
      periodType:    formData.get("periodType") as string,
      periodYear:    formData.get("periodYear"),
      periodQuarter: formData.get("periodQuarter") || undefined,
      periodMonth:   formData.get("periodMonth") || undefined,
      orgUnitId:     (formData.get("orgUnitId") as string) || undefined,
      startDate:     formData.get("startDate") as string,
      endDate:       formData.get("endDate") as string,
      usesWeighting: formData.get("usesWeighting") === "true",
      status:        formData.get("status") as string,
    };

    const parsed = planUpdateSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;
    await db
      .update(plans)
      .set({
        orgUnitId:     d.orgUnitId ?? null,
        title:         d.title,
        description:   d.description || null,
        periodType:    d.periodType,
        periodYear:    d.periodYear,
        periodQuarter: d.periodQuarter ?? null,
        periodMonth:   d.periodMonth ?? null,
        startDate:     d.startDate,
        endDate:       d.endDate,
        status:        d.status,
        usesWeighting: d.usesWeighting,
        updatedAt:     new Date(),
      })
      .where(eq(plans.id, id));

    revalidatePath("/plans");
    revalidatePath(`/plans/${id}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Change Status ─────────────────────────────────────────────

export async function changePlanStatus(
  planId: string,
  status: "draft" | "active" | "closed"
): Promise<ActionResult> {
  try {
    // Require at minimum plans:status so unauthenticated / unpermissioned users are
    // rejected immediately. Reopen (closed→active) requires plans:reopen on top of this.
    const session = await requirePermission("plans:status");
    const superAdmin = await isSuperAdmin(session.user.id);

    const parsed = changePlanStatusSchema.safeParse({ planId, status });
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл." };
    }

    const [current] = await db
      .select({
        organizationId: plans.organizationId,
        status: plans.status,
        usesWeighting: plans.usesWeighting,
      })
      .from(plans)
      .where(eq(plans.id, planId))
      .limit(1);
    if (!current) return { ok: false, error: "Төлөвлөгөө олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (current.organizationId !== orgId) {
        return { ok: false, error: "Энэ төлөвлөгөөний статусыг өөрчлөх эрх байхгүй." };
      }
    }

    const isReopenTransition = current.status === "closed" && status === "active";

    // Reopen requires dedicated permission — enforce it explicitly
    if (isReopenTransition) {
      await requirePermission("plans:reopen");
    }

    // Transition matrix
    //   draft  → active   (plans:status)
    //   active → closed   (plans:status)
    //   closed → active   (plans:reopen — already checked above)
    const allowed: Record<string, string[]> = {
      draft:  ["active"],
      active: ["closed"],
      closed: ["active"],
    };
    if (!allowed[current.status]?.includes(status)) {
      return {
        ok: false,
        error: `"${statusLabel(current.status)}" төлвөөс "${statusLabel(status)}" руу шилжих боломжгүй.`,
      };
    }

    // Activation checks (draft → active or closed → active)
    if (status === "active") {
      const [{ itemCount }] = await db
        .select({ itemCount: count() })
        .from(planItems)
        .where(eq(planItems.planId, planId));

      if (itemCount === 0) {
        return { ok: false, error: "Идэвхжүүлэхийн тулд наад зах нь нэг зорилт нэмэх шаардлагатай." };
      }

      if (current.usesWeighting) {
        const allItems = await db
          .select({ parentId: planItems.parentId, weight: planItems.weight })
          .from(planItems)
          .where(eq(planItems.planId, planId));

        // Group siblings by their parentId key and sum weights
        const groups: Record<string, number> = {};
        for (const item of allItems) {
          const key = item.parentId ?? "__root__";
          groups[key] = (groups[key] ?? 0) + parseFloat(item.weight ?? "0");
        }

        for (const [, sum] of Object.entries(groups)) {
          if (Math.abs(sum - 100) > 0.01) {
            return {
              ok: false,
              error: "Идэвхжүүлэхийн тулд бүх түвшний зорилтуудын жингийн нийлбэр 100% байх ёстой.",
            };
          }
        }
      }
    }

    await db
      .update(plans)
      .set({ status, updatedAt: new Date() })
      .where(eq(plans.id, planId));

    if (isReopenTransition) {
      await logAudit({
        organizationId: current.organizationId,
        userId:         session.user.id,
        action:         "plan.reopen",
        entityType:     "plan",
        entityId:       planId,
        metadata:       { previousStatus: "closed", newStatus: "active" },
      });
    }

    revalidatePath("/plans");
    revalidatePath(`/plans/${planId}/edit`);
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Delete ────────────────────────────────────────────────────

export async function deletePlan(id: string): Promise<ActionResult> {
  try {
    await requirePermission("plans:delete");

    const [current] = await db
      .select({ organizationId: plans.organizationId })
      .from(plans)
      .where(eq(plans.id, id))
      .limit(1);
    if (!current) return { ok: false, error: "Төлөвлөгөө олдсонгүй." };

    const [itemCheck] = await db
      .select({ id: planItems.id })
      .from(planItems)
      .where(eq(planItems.planId, id))
      .limit(1);
    if (itemCheck) {
      return {
        ok: false,
        error: "Зорилттой төлөвлөгөөг устгах боломжгүй. Эхлээд зорилтуудыг устгана уу.",
      };
    }

    await db.delete(evaluations).where(
      and(eq(evaluations.targetType, "plan"), eq(evaluations.targetId, id))
    );
    await db.delete(plans).where(eq(plans.id, id));

    await logAudit({
      organizationId: current.organizationId,
      userId:         (await requireSession()).user.id,
      action:         "plan.delete",
      entityType:     "plan",
      entityId:       id,
      metadata:       {},
    });

    revalidatePath("/plans");
    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

function statusLabel(s: string) {
  return s === "draft" ? "Ноорог" : s === "active" ? "Идэвхтэй" : "Хаагдсан";
}
