"use server";

import { revalidatePath } from "next/cache";
import { eq, and, avg } from "drizzle-orm";
import { db } from "@/db";
import {
  fulfillments,
  planItems,
  plans,
  tasks,
  users,
} from "@/db/schema";
import {
  requirePermission,
  requireSession,
  isSuperAdmin,
  getSessionOrgId,
} from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { fulfillmentFormSchema, rejectFulfillmentSchema } from "@/lib/validators/fulfillments";
import { computePlanCompletion } from "@/lib/fulfillment-utils";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────

export type FulfillmentRow = {
  id: string;
  organizationId: string;
  planItemId: string;
  actualValue: string | null;
  percentage: string;
  note: string | null;
  reportedBy: string;
  reportedAt: Date;
  status: "draft" | "submitted" | "approved" | "rejected";
  approvedBy: string | null;
  approvedAt: Date | null;
  rejectionNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  reporterName: string | null;
  approverName: string | null;
};

/** Computed plan completion with two views: official (approved) and preliminary (approved+submitted). */
export type PlanCompletion = {
  officialPct: number;
  preliminaryPct: number;
  approvedCount: number;
  submittedCount: number;
  totalItems: number;
};

// ── Helpers ───────────────────────────────────────────────────

/** Verify the plan item belongs to the session user's org. Returns the item + plan. */
async function getPlanItemScoped(planItemId: string) {
  const session = await requireSession();
  const superAdmin = await isSuperAdmin(session.user.id);

  const [row] = await db
    .select({
      id: planItems.id,
      planId: planItems.planId,
      organizationId: plans.organizationId,
      ownerId: planItems.ownerId,
      targetValue: planItems.targetValue,
      parentId: planItems.parentId,
      weight: planItems.weight,
    })
    .from(planItems)
    .innerJoin(plans, eq(planItems.planId, plans.id))
    .where(eq(planItems.id, planItemId))
    .limit(1);

  if (!row) return null;

  if (!superAdmin) {
    const orgId = await getSessionOrgId();
    if (row.organizationId !== orgId) return null;
  }

  return { item: row, session, superAdmin };
}

// ── Read ──────────────────────────────────────────────────────

/** Get fulfillment record for a single plan item. */
export async function getFulfillmentByPlanItem(
  planItemId: string
): Promise<FulfillmentRow | null> {
  await requirePermission("fulfillments:list");

  const [row] = await db
    .select({
      id: fulfillments.id,
      organizationId: fulfillments.organizationId,
      planItemId: fulfillments.planItemId,
      actualValue: fulfillments.actualValue,
      percentage: fulfillments.percentage,
      note: fulfillments.note,
      reportedBy: fulfillments.reportedBy,
      reportedAt: fulfillments.reportedAt,
      status: fulfillments.status,
      approvedBy: fulfillments.approvedBy,
      approvedAt: fulfillments.approvedAt,
      rejectionNote: fulfillments.rejectionNote,
      createdAt: fulfillments.createdAt,
      updatedAt: fulfillments.updatedAt,
    })
    .from(fulfillments)
    .where(eq(fulfillments.planItemId, planItemId))
    .limit(1);

  if (!row) return null;

  const userIds = [row.reportedBy, ...(row.approvedBy ? [row.approvedBy] : [])];
  const allUsers = await db
    .select({ id: users.id, name: users.name })
    .from(users)
    .where(
      userIds.length === 1
        ? eq(users.id, userIds[0])
        : eq(users.id, userIds[0])
    );
  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u.name]));

  return {
    ...row,
    reporterName: userMap[row.reportedBy] ?? null,
    approverName: row.approvedBy ? (userMap[row.approvedBy] ?? null) : null,
  } as FulfillmentRow;
}

/** Get all fulfillments for a plan, keyed by planItemId. */
export async function getFulfillmentsByPlan(
  planId: string
): Promise<Map<string, FulfillmentRow>> {
  await requirePermission("fulfillments:list");

  const rows = await db
    .select({
      id: fulfillments.id,
      organizationId: fulfillments.organizationId,
      planItemId: fulfillments.planItemId,
      actualValue: fulfillments.actualValue,
      percentage: fulfillments.percentage,
      note: fulfillments.note,
      reportedBy: fulfillments.reportedBy,
      reportedAt: fulfillments.reportedAt,
      status: fulfillments.status,
      approvedBy: fulfillments.approvedBy,
      approvedAt: fulfillments.approvedAt,
      rejectionNote: fulfillments.rejectionNote,
      createdAt: fulfillments.createdAt,
      updatedAt: fulfillments.updatedAt,
    })
    .from(fulfillments)
    .innerJoin(planItems, eq(fulfillments.planItemId, planItems.id))
    .where(eq(planItems.planId, planId));

  if (rows.length === 0) return new Map();

  const userIds = [
    ...new Set([
      ...rows.map((r) => r.reportedBy),
      ...rows.flatMap((r) => (r.approvedBy ? [r.approvedBy] : [])),
    ]),
  ];
  const allUsers =
    userIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(eq(users.id, userIds[0]))
      : [];
  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u.name]));

  const result = new Map<string, FulfillmentRow>();
  for (const row of rows) {
    result.set(row.planItemId, {
      ...row,
      reporterName: userMap[row.reportedBy] ?? null,
      approverName: row.approvedBy ? (userMap[row.approvedBy] ?? null) : null,
    } as FulfillmentRow);
  }
  return result;
}

/** Suggest a fulfillment percentage for a plan item.
 *  Priority: task avg > target/actual calculation > 0 */
export async function getSuggestedPercentage(
  planItemId: string
): Promise<{ suggested: number | null; source: "tasks" | "formula" | null }> {
  const ctx = await getPlanItemScoped(planItemId);
  if (!ctx) return { suggested: null, source: null };

  // Try tasks avg first
  const [taskAvg] = await db
    .select({ avg: avg(tasks.progressPercent) })
    .from(tasks)
    .where(
      and(
        eq(tasks.planItemId, planItemId),
        eq(tasks.organizationId, ctx.item.organizationId)
      )
    );

  if (taskAvg?.avg !== null && taskAvg?.avg !== undefined) {
    return { suggested: Math.round(parseFloat(String(taskAvg.avg))), source: "tasks" };
  }

  return { suggested: null, source: null };
}

/** Get plan completion stats. */
export async function getPlanCompletion(planId: string): Promise<PlanCompletion | null> {
  await requirePermission("fulfillments:list");

  const [plan] = await db
    .select({ id: plans.id, usesWeighting: plans.usesWeighting })
    .from(plans)
    .where(eq(plans.id, planId))
    .limit(1);
  if (!plan) return null;

  const allItems = await db
    .select({ id: planItems.id, parentId: planItems.parentId, weight: planItems.weight })
    .from(planItems)
    .where(eq(planItems.planId, planId));

  if (allItems.length === 0) {
    return { officialPct: 0, preliminaryPct: 0, approvedCount: 0, submittedCount: 0, totalItems: 0 };
  }

  const fRows = await db
    .select({
      planItemId: fulfillments.planItemId,
      percentage: fulfillments.percentage,
      status: fulfillments.status,
    })
    .from(fulfillments)
    .innerJoin(planItems, eq(fulfillments.planItemId, planItems.id))
    .where(eq(planItems.planId, planId));

  const fulfillmentMap = new Map(
    fRows.map((r) => [r.planItemId, { percentage: r.percentage, status: r.status }])
  );

  const { officialPct, preliminaryPct } = computePlanCompletion(
    allItems,
    fulfillmentMap,
    plan.usesWeighting
  );

  return {
    officialPct: Math.round(officialPct * 10) / 10,
    preliminaryPct: Math.round(preliminaryPct * 10) / 10,
    approvedCount: fRows.filter((r) => r.status === "approved").length,
    submittedCount: fRows.filter((r) => r.status === "submitted").length,
    totalItems: allItems.length,
  };
}

// ── Upsert (create or update draft) ──────────────────────────

export async function upsertFulfillment(
  planItemId: string,
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await getPlanItemScoped(planItemId);
    if (!ctx) return { ok: false, error: "Зорилт олдсонгүй." };

    const { session, item } = ctx;
    const isOwner = item.ownerId === session.user.id;

    if (!isOwner) {
      await requirePermission("fulfillments:create");
    }

    const raw = {
      percentage: formData.get("percentage"),
      actualValue: formData.get("actualValue") || null,
      note: (formData.get("note") as string) || "",
    };

    const parsed = fulfillmentFormSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;

    // Check existing
    const [existing] = await db
      .select({ id: fulfillments.id, status: fulfillments.status })
      .from(fulfillments)
      .where(eq(fulfillments.planItemId, planItemId))
      .limit(1);

    if (existing && existing.status === "approved") {
      return { ok: false, error: "Баталгаажсан биелэлтийг засах боломжгүй." };
    }
    if (existing && existing.status === "submitted") {
      return { ok: false, error: "Илгээсэн биелэлтийг засахын тулд эхлээд хянагдаж байгааг цуцлана уу." };
    }

    const now = new Date();
    let id: string;

    if (existing) {
      await db
        .update(fulfillments)
        .set({
          percentage: String(d.percentage),
          actualValue: d.actualValue !== null ? String(d.actualValue) : null,
          note: d.note || null,
          reportedBy: session.user.id,
          reportedAt: now,
          status: "draft",
          rejectionNote: null,
          updatedAt: now,
        })
        .where(eq(fulfillments.id, existing.id));
      id = existing.id;
    } else {
      const [created] = await db
        .insert(fulfillments)
        .values({
          organizationId: item.organizationId,
          planItemId,
          percentage: String(d.percentage),
          actualValue: d.actualValue !== null ? String(d.actualValue) : null,
          note: d.note || null,
          reportedBy: session.user.id,
          status: "draft",
        })
        .returning({ id: fulfillments.id });
      id = created.id;
    }

    await logAudit({
      organizationId: item.organizationId,
      userId: session.user.id,
      action: existing ? "fulfillment.update" : "fulfillment.create",
      entityType: "fulfillment",
      entityId: id,
      metadata: { planItemId, percentage: d.percentage },
    });

    revalidatePath(`/plans/${(await db.select({ planId: planItems.planId }).from(planItems).where(eq(planItems.id, planItemId)).limit(1))[0]?.planId}`);
    return { ok: true, data: { id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Submit ────────────────────────────────────────────────────

export async function submitFulfillment(id: string): Promise<ActionResult> {
  try {
    const session = await requireSession();

    const [row] = await db
      .select({
        id: fulfillments.id,
        planItemId: fulfillments.planItemId,
        organizationId: fulfillments.organizationId,
        reportedBy: fulfillments.reportedBy,
        status: fulfillments.status,
      })
      .from(fulfillments)
      .where(eq(fulfillments.id, id))
      .limit(1);

    if (!row) return { ok: false, error: "Биелэлт олдсонгүй." };

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (row.organizationId !== orgId)
        return { ok: false, error: "Энэ биелэлтийг илгээх эрх байхгүй." };
    }

    const [item] = await db
      .select({ ownerId: planItems.ownerId, title: planItems.title })
      .from(planItems)
      .where(eq(planItems.id, row.planItemId))
      .limit(1);

    const isOwner = item?.ownerId === session.user.id;
    if (!isOwner && !superAdmin) {
      await requirePermission("fulfillments:submit");
    }

    if (row.status !== "draft" && row.status !== "rejected") {
      return { ok: false, error: `"${row.status}" төлвөөс илгээх боломжгүй.` };
    }

    await db
      .update(fulfillments)
      .set({ status: "submitted", updatedAt: new Date() })
      .where(eq(fulfillments.id, id));

    await logAudit({
      organizationId: row.organizationId,
      userId: session.user.id,
      action: "fulfillment.submit",
      entityType: "fulfillment",
      entityId: id,
      metadata: { planItemId: row.planItemId },
    });

    const [planRow] = await db
      .select({ planId: planItems.planId })
      .from(planItems)
      .where(eq(planItems.id, row.planItemId))
      .limit(1);
    if (planRow) revalidatePath(`/plans/${planRow.planId}`);

    // Notify plan item owner when fulfillment is submitted for review
    if (item?.ownerId) {
      void notify({
        organizationId: row.organizationId,
        userId:         item.ownerId,
        actorId:        session.user.id,
        type:           "fulfillment_submitted",
        title:          "Биелэлт хянуулахаар ирлээ",
        body:           `"${item.title}" зорилтын биелэлт батлуулахаар ирүүлэгдлээ.`,
        link:           planRow ? `/plans/${planRow.planId}` : undefined,
      });
    }

    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Approve ───────────────────────────────────────────────────

export async function approveFulfillment(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("fulfillments:approve");

    const [row] = await db
      .select({
        id: fulfillments.id,
        planItemId: fulfillments.planItemId,
        organizationId: fulfillments.organizationId,
        reportedBy: fulfillments.reportedBy,
        status: fulfillments.status,
      })
      .from(fulfillments)
      .where(eq(fulfillments.id, id))
      .limit(1);

    if (!row) return { ok: false, error: "Биелэлт олдсонгүй." };

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (row.organizationId !== orgId)
        return { ok: false, error: "Энэ биелэлтийг батлах эрх байхгүй." };
    }

    if (row.status !== "submitted") {
      return { ok: false, error: "Зөвхөн илгээгдсэн биелэлтийг батлах боломжтой." };
    }

    const now = new Date();
    await db
      .update(fulfillments)
      .set({
        status: "approved",
        approvedBy: session.user.id,
        approvedAt: now,
        rejectionNote: null,
        updatedAt: now,
      })
      .where(eq(fulfillments.id, id));

    await logAudit({
      organizationId: row.organizationId,
      userId: session.user.id,
      action: "fulfillment.approve",
      entityType: "fulfillment",
      entityId: id,
      metadata: { planItemId: row.planItemId },
    });

    const [planRow] = await db
      .select({ planId: planItems.planId })
      .from(planItems)
      .where(eq(planItems.id, row.planItemId))
      .limit(1);

    await notify({
      organizationId: row.organizationId,
      userId:         row.reportedBy,
      actorId:        session.user.id,
      type:           "fulfillment_approved",
      title:          "Биелэлт баталгаажлаа",
      body:           "Таны илгээсэн биелэлт баталгаажлаа.",
      link:           planRow ? `/plans/${planRow.planId}` : undefined,
    });

    if (planRow) revalidatePath(`/plans/${planRow.planId}`);

    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Reject ────────────────────────────────────────────────────

export async function rejectFulfillment(
  formData: FormData
): Promise<ActionResult> {
  try {
    const session = await requirePermission("fulfillments:approve");

    const raw = {
      id: formData.get("id") as string,
      rejectionNote: formData.get("rejectionNote") as string,
    };

    const parsed = rejectFulfillmentSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const { id, rejectionNote } = parsed.data;

    const [row] = await db
      .select({
        id: fulfillments.id,
        planItemId: fulfillments.planItemId,
        organizationId: fulfillments.organizationId,
        reportedBy: fulfillments.reportedBy,
        status: fulfillments.status,
      })
      .from(fulfillments)
      .where(eq(fulfillments.id, id))
      .limit(1);

    if (!row) return { ok: false, error: "Биелэлт олдсонгүй." };

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (row.organizationId !== orgId)
        return { ok: false, error: "Энэ биелэлтийг татгалзах эрх байхгүй." };
    }

    if (row.status !== "submitted") {
      return { ok: false, error: "Зөвхөн илгээгдсэн биелэлтийг татгалзах боломжтой." };
    }

    await db
      .update(fulfillments)
      .set({
        status: "rejected",
        rejectionNote,
        updatedAt: new Date(),
      })
      .where(eq(fulfillments.id, id));

    await logAudit({
      organizationId: row.organizationId,
      userId: session.user.id,
      action: "fulfillment.reject",
      entityType: "fulfillment",
      entityId: id,
      metadata: { planItemId: row.planItemId, rejectionNote },
    });

    const [planRow] = await db
      .select({ planId: planItems.planId })
      .from(planItems)
      .where(eq(planItems.id, row.planItemId))
      .limit(1);

    await notify({
      organizationId: row.organizationId,
      userId:         row.reportedBy,
      actorId:        session.user.id,
      type:           "fulfillment_rejected",
      title:          "Биелэлт буцаагдлаа",
      body:           `Таны биелэлт буцаагдлаа. Шалтгаан: ${rejectionNote}`,
      link:           planRow ? `/plans/${planRow.planId}` : undefined,
    });

    if (planRow) revalidatePath(`/plans/${planRow.planId}`);

    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Reopen (rejected → draft) ─────────────────────────────────

export async function reopenFulfillment(id: string): Promise<ActionResult> {
  try {
    const session = await requireSession();

    const [row] = await db
      .select({
        id: fulfillments.id,
        planItemId: fulfillments.planItemId,
        organizationId: fulfillments.organizationId,
        reportedBy: fulfillments.reportedBy,
        status: fulfillments.status,
      })
      .from(fulfillments)
      .where(eq(fulfillments.id, id))
      .limit(1);

    if (!row) return { ok: false, error: "Биелэлт олдсонгүй." };

    if (row.status !== "rejected") {
      return { ok: false, error: "Зөвхөн татгалзсан биелэлтийг дахин нээж болно." };
    }

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (row.organizationId !== orgId)
        return { ok: false, error: "Энэ биелэлтийг засах эрх байхгүй." };
    }

    const [item] = await db
      .select({ ownerId: planItems.ownerId })
      .from(planItems)
      .where(eq(planItems.id, row.planItemId))
      .limit(1);

    const isOwner = item?.ownerId === session.user.id;
    if (!isOwner && !superAdmin) {
      await requirePermission("fulfillments:submit");
    }

    await db
      .update(fulfillments)
      .set({ status: "draft", rejectionNote: null, updatedAt: new Date() })
      .where(eq(fulfillments.id, id));

    const [planRow] = await db
      .select({ planId: planItems.planId })
      .from(planItems)
      .where(eq(planItems.id, row.planItemId))
      .limit(1);
    if (planRow) revalidatePath(`/plans/${planRow.planId}`);

    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
