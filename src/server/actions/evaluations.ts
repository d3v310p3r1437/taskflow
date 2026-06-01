"use server";

import { revalidatePath } from "next/cache";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/db";
import { evaluations, planItems, plans, users } from "@/db/schema";
import {
  requirePermission,
  requireSession,
  isSuperAdmin,
  getSessionOrgId,
} from "@/lib/rbac";
import { logAudit } from "@/lib/audit";
import { notify } from "@/lib/notify";
import { evaluationFormSchema } from "@/lib/validators/evaluations";
import { zodFieldErrors } from "./types";
import type { ActionResult } from "./types";

// ── Types ─────────────────────────────────────────────────────

export type EvaluationTargetType =
  | "plan_item"
  | "fulfillment"
  | "plan"
  | "task"
  | "user";

export type EvaluationRow = {
  id: string;
  organizationId: string;
  targetType: EvaluationTargetType;
  targetId: string;
  evaluatorId: string;
  evaluationType: "self" | "manager";
  score: string;
  maxScore: string;
  scorePercentage: string;
  comment: string | null;
  status: "draft" | "final";
  evaluatedAt: Date;
  createdAt: Date;
  updatedAt: Date;
  evaluatorName: string | null;
};

export type EvaluationPair = {
  self: EvaluationRow | null;
  manager: EvaluationRow | null;
};

// ── Helpers ───────────────────────────────────────────────────

async function getOrgIdForPlanItem(planItemId: string): Promise<string | null> {
  const [row] = await db
    .select({ organizationId: plans.organizationId })
    .from(planItems)
    .innerJoin(plans, eq(planItems.planId, plans.id))
    .where(eq(planItems.id, planItemId))
    .limit(1);
  return row?.organizationId ?? null;
}

function computeScorePercentage(score: number, maxScore: number): string {
  if (maxScore === 0) return "0";
  return String(Math.min(100, Math.round((score / maxScore) * 100 * 100) / 100));
}

// ── Read ──────────────────────────────────────────────────────

/**
 * Get self+manager evaluation pairs for all plan_items in a plan.
 * Requires only an active session; org isolation enforced by RLS.
 */
export async function getEvaluationsByPlanForDisplay(
  planId: string
): Promise<Map<string, EvaluationPair>> {
  await requireSession();

  const rows = await db
    .select({
      id: evaluations.id,
      organizationId: evaluations.organizationId,
      targetType: evaluations.targetType,
      targetId: evaluations.targetId,
      evaluatorId: evaluations.evaluatorId,
      evaluationType: evaluations.evaluationType,
      score: evaluations.score,
      maxScore: evaluations.maxScore,
      scorePercentage: evaluations.scorePercentage,
      comment: evaluations.comment,
      status: evaluations.status,
      evaluatedAt: evaluations.evaluatedAt,
      createdAt: evaluations.createdAt,
      updatedAt: evaluations.updatedAt,
    })
    .from(evaluations)
    .innerJoin(planItems, eq(evaluations.targetId, planItems.id))
    .where(
      and(
        eq(planItems.planId, planId),
        eq(evaluations.targetType, "plan_item")
      )
    );

  if (rows.length === 0) return new Map();

  const evaluatorIds = [...new Set(rows.map((r) => r.evaluatorId))];
  const allUsers =
    evaluatorIds.length > 0
      ? await db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, evaluatorIds))
      : [];
  const userMap = Object.fromEntries(allUsers.map((u) => [u.id, u.name]));

  const result = new Map<string, EvaluationPair>();
  for (const row of rows) {
    const pair = result.get(row.targetId) ?? { self: null, manager: null };
    const evalRow: EvaluationRow = {
      ...row,
      targetType: row.targetType as EvaluationTargetType,
      evaluationType: row.evaluationType as "self" | "manager",
      status: row.status as "draft" | "final",
      evaluatorName: userMap[row.evaluatorId] ?? null,
    };
    if (row.evaluationType === "self") pair.self = evalRow;
    else pair.manager = evalRow;
    result.set(row.targetId, pair);
  }
  return result;
}

// ── Upsert (create or update draft) ──────────────────────────

/**
 * Create or update a draft evaluation.
 * - self type: allowed for the plan_item's owner without evaluations:create
 * - manager type: requires evaluations:create permission
 * UNIQUE per (target_type, target_id, evaluation_type) — upserts in place.
 */
export async function upsertEvaluation(
  targetType: EvaluationTargetType,
  targetId: string,
  evaluationType: "self" | "manager",
  formData: FormData
): Promise<ActionResult<{ id: string }>> {
  try {
    const session = await requireSession();
    const superAdmin = await isSuperAdmin(session.user.id);

    if (evaluationType === "manager") {
      await requirePermission("evaluations:create");
    } else {
      // self: must be the plan_item's owner (superAdmin bypasses)
      if (!superAdmin && targetType === "plan_item") {
        const [item] = await db
          .select({ ownerId: planItems.ownerId })
          .from(planItems)
          .where(eq(planItems.id, targetId))
          .limit(1);
        if (!item) return { ok: false, error: "Зорилт олдсонгүй." };
        if (item.ownerId !== session.user.id) {
          return {
            ok: false,
            error: "Өөрийн үнэлгээг зөвхөн зорилтын хариуцагч өгч болно.",
          };
        }
      }
    }

    const raw = {
      score: formData.get("score"),
      maxScore: formData.get("maxScore"),
      comment: (formData.get("comment") as string) || "",
    };

    const parsed = evaluationFormSchema.safeParse(raw);
    if (!parsed.success) {
      return {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Буруу өгөгдөл.",
        fieldErrors: zodFieldErrors(parsed.error.issues),
      };
    }

    const d = parsed.data;
    const scorePercentage = computeScorePercentage(d.score, d.maxScore);

    // Resolve organizationId
    let organizationId: string | null = null;
    if (targetType === "plan_item") {
      organizationId = await getOrgIdForPlanItem(targetId);
    }

    if (!organizationId) {
      if (superAdmin) return { ok: false, error: "Байгууллага олдсонгүй." };
      const orgId = await getSessionOrgId();
      organizationId = orgId;
    }

    if (!organizationId) return { ok: false, error: "Байгууллага олдсонгүй." };

    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (organizationId !== orgId)
        return { ok: false, error: "Энэ объектыг үнэлэх эрх байхгүй." };
    }

    // UNIQUE lookup: one evaluation per (target + type)
    const [existing] = await db
      .select({ id: evaluations.id, status: evaluations.status })
      .from(evaluations)
      .where(
        and(
          eq(evaluations.targetType, targetType),
          eq(evaluations.targetId, targetId),
          eq(evaluations.evaluationType, evaluationType)
        )
      )
      .limit(1);

    if (existing?.status === "final") {
      return {
        ok: false,
        error: "Дүгнэлт болгосон үнэлгээг засах боломжгүй. Эрхтэй хэрэглэгч дахин нээнэ.",
      };
    }

    const now = new Date();
    let id: string;

    if (existing) {
      await db
        .update(evaluations)
        .set({
          evaluatorId: session.user.id,
          score: String(d.score),
          maxScore: String(d.maxScore),
          scorePercentage,
          comment: d.comment || null,
          evaluatedAt: now,
          updatedAt: now,
        })
        .where(eq(evaluations.id, existing.id));
      id = existing.id;
    } else {
      const [created] = await db
        .insert(evaluations)
        .values({
          organizationId,
          targetType,
          targetId,
          evaluatorId: session.user.id,
          evaluationType,
          score: String(d.score),
          maxScore: String(d.maxScore),
          scorePercentage,
          comment: d.comment || null,
          status: "draft",
        })
        .returning({ id: evaluations.id });
      id = created.id;
    }

    await logAudit({
      organizationId,
      userId: session.user.id,
      action: existing ? "evaluation.update" : "evaluation.create",
      entityType: "evaluation",
      entityId: id,
      metadata: { targetType, targetId, evaluationType, score: d.score, maxScore: d.maxScore },
    });

    if (targetType === "plan_item") {
      const [planRow] = await db
        .select({ planId: planItems.planId, ownerId: planItems.ownerId })
        .from(planItems)
        .where(eq(planItems.id, targetId))
        .limit(1);

      if (evaluationType === "manager" && planRow?.ownerId) {
        await notify({
          organizationId,
          userId:  planRow.ownerId,
          actorId: session.user.id,
          type:    "evaluation_received",
          title:   "Менежерийн үнэлгээ ирлээ",
          body:    "Таны зорилтад менежерийн үнэлгээ өгөгдлөө.",
          link:    planRow ? `/plans/${planRow.planId}` : undefined,
        });
      }

      if (planRow) revalidatePath(`/plans/${planRow.planId}`);
    }

    return { ok: true, data: { id } };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Finalize (draft → final) ──────────────────────────────────

export async function finalizeEvaluation(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("evaluations:finalize");

    const [row] = await db
      .select({
        id: evaluations.id,
        organizationId: evaluations.organizationId,
        targetType: evaluations.targetType,
        targetId: evaluations.targetId,
        evaluatorId: evaluations.evaluatorId,
        status: evaluations.status,
      })
      .from(evaluations)
      .where(eq(evaluations.id, id))
      .limit(1);

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (row.organizationId !== orgId)
        return { ok: false, error: "Энэ үнэлгээг дүгнэлт болгох эрх байхгүй." };
    }

    if (row.status !== "draft") {
      return { ok: false, error: "Зөвхөн ноорог үнэлгээг дүгнэлт болгох боломжтой." };
    }

    await db
      .update(evaluations)
      .set({ status: "final", updatedAt: new Date() })
      .where(eq(evaluations.id, id));

    await logAudit({
      organizationId: row.organizationId,
      userId: session.user.id,
      action: "evaluation.finalize",
      entityType: "evaluation",
      entityId: id,
      metadata: { targetType: row.targetType, targetId: row.targetId },
    });

    if (row.targetType === "plan_item") {
      const [planRow] = await db
        .select({ planId: planItems.planId })
        .from(planItems)
        .where(eq(planItems.id, row.targetId))
        .limit(1);
      if (planRow) revalidatePath(`/plans/${planRow.planId}`);
    }

    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}

// ── Reopen (final → draft) ────────────────────────────────────

export async function reopenEvaluation(id: string): Promise<ActionResult> {
  try {
    const session = await requirePermission("evaluations:finalize");

    const [row] = await db
      .select({
        id: evaluations.id,
        organizationId: evaluations.organizationId,
        targetType: evaluations.targetType,
        targetId: evaluations.targetId,
        status: evaluations.status,
      })
      .from(evaluations)
      .where(eq(evaluations.id, id))
      .limit(1);

    if (!row) return { ok: false, error: "Үнэлгээ олдсонгүй." };

    const superAdmin = await isSuperAdmin(session.user.id);
    if (!superAdmin) {
      const orgId = await getSessionOrgId();
      if (row.organizationId !== orgId)
        return { ok: false, error: "Энэ үнэлгээг дахин нээх эрх байхгүй." };
    }

    if (row.status !== "final") {
      return { ok: false, error: "Зөвхөн дүгнэлт болгосон үнэлгээг дахин нээж болно." };
    }

    await db
      .update(evaluations)
      .set({ status: "draft", updatedAt: new Date() })
      .where(eq(evaluations.id, id));

    await logAudit({
      organizationId: row.organizationId,
      userId: session.user.id,
      action: "evaluation.reopen",
      entityType: "evaluation",
      entityId: id,
      metadata: { targetType: row.targetType, targetId: row.targetId },
    });

    if (row.targetType === "plan_item") {
      const [planRow] = await db
        .select({ planId: planItems.planId })
        .from(planItems)
        .where(eq(planItems.id, row.targetId))
        .limit(1);
      if (planRow) revalidatePath(`/plans/${planRow.planId}`);
    }

    return { ok: true, data: undefined };
  } catch (err: unknown) {
    return { ok: false, error: err instanceof Error ? err.message : "Алдаа гарлаа." };
  }
}
